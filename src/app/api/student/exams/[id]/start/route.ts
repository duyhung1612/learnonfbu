import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canStudentAccessExam } from "@/lib/exam-access";
import { finalizeAttempt } from "@/lib/attempt-service";
import { shuffleArray } from "@/lib/grading";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canStudentAccessExam({
    studentId: guard.user.id,
    examId: id,
  });

  if (!access.allowed || !access.exam) {
    return NextResponse.json(
      { error: access.reason || "Bạn không có quyền làm bài kiểm tra này." },
      { status: 403 }
    );
  }

  const exam = access.exam;
  const now = new Date();

  if (exam.status === "CLOSED" || (exam.closeAt && now >= exam.closeAt)) {
    return NextResponse.json(
      { error: "Bài kiểm tra này đã đóng, không thể làm bài mới." },
      { status: 400 }
    );
  }

  if (exam.openAt && now < exam.openAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra chưa đến thời gian mở." },
      { status: 400 }
    );
  }

  const existingAttempts = await prisma.attempt.findMany({
    where: { studentId: guard.user.id, examId: exam.id },
    orderBy: { attemptNumber: "asc" },
  });

  for (const att of existingAttempts) {
    if (att.status === "IN_PROGRESS") {
      if (now >= att.expiresAt) {
        await finalizeAttempt(att.id, "AUTO_SUBMITTED");
      } else {
        return NextResponse.json({
          attemptId: att.id,
          resumed: true,
        });
      }
    }
  }

  const refreshedCount = await prisma.attempt.count({
    where: { studentId: guard.user.id, examId: exam.id },
  });

  if (refreshedCount >= exam.maxAttempts) {
    return NextResponse.json(
      {
        error: `Bạn đã hết số lần làm bài cho phép (tối đa ${exam.maxAttempts} lần).`,
      },
      { status: 400 }
    );
  }

  const questions = await prisma.question.findMany({
    where: { examId: exam.id },
    orderBy: { orderIndex: "asc" },
    include: { choices: { orderBy: { orderIndex: "asc" } } },
  });

  if (questions.length === 0) {
    return NextResponse.json(
      { error: "Bài kiểm tra chưa có câu hỏi nào." },
      { status: 400 }
    );
  }

  const questionIds = questions.map((q) => q.id);
  const orderedQuestionIds = exam.shuffleQuestions
    ? shuffleArray(questionIds)
    : questionIds;

  const choiceOrders: Record<string, string[]> = {};
  for (const q of questions) {
    const cIds = q.choices.map((c) => c.id);
    choiceOrders[q.id] = exam.shuffleChoices ? shuffleArray(cIds) : cIds;
  }

  const durationMs = exam.durationMinutes * 60 * 1000;
  let expiresAt = new Date(now.getTime() + durationMs);
  if (exam.closeAt && exam.closeAt < expiresAt) {
    expiresAt = exam.closeAt;
  }

  const created = await prisma.attempt.create({
    data: {
      studentId: guard.user.id,
      examId: exam.id,
      attemptNumber: refreshedCount + 1,
      questionOrder: orderedQuestionIds,
      choiceOrders,
      startedAt: now,
      expiresAt,
      totalQuestions: questions.length,
      status: "IN_PROGRESS",
    },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "START_EXAM",
    examId: exam.id,
    detail: `Bắt đầu lượt ${created.attemptNumber} bài "${exam.title}"`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({ attemptId: created.id, resumed: false }, { status: 201 });
}
