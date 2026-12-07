import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { resolveExamCoverUrl } from "@/lib/exam-cover";

export async function GET() {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const studentId = guard.user.id;
  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId },
    select: { classId: true },
  });
  const classIds = enrollments.map((e) => e.classId);

  const exams = await prisma.exam.findMany({
    where: {
      deletedAt: null,
      status: { in: ["PUBLISHED", "CLOSED"] },
      OR: [
        ...(classIds.length > 0
          ? [{ allowedClasses: { some: { classId: { in: classIds } } } }]
          : []),
        { allowedStudents: { some: { studentId } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { fullName: true } },
      allowedClasses: {
        select: { class: { select: { id: true, code: true, name: true } } },
      },
      _count: { select: { questions: true } },
      attempts: {
        where: { studentId },
        orderBy: { attemptNumber: "desc" },
      },
    },
  });

  const now = new Date();
  const formatted = await Promise.all(
    exams.map(async (exam) => {
      // Tự chốt lượt làm hết giờ nếu còn treo IN_PROGRESS
      const attempts = await Promise.all(
        exam.attempts.map(async (att) => {
          if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
            const finalized = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
            return finalized ?? att;
          }
          return att;
        })
      );

      const submittedAttempts = attempts.filter((a) => a.status !== "IN_PROGRESS");
      const activeAttempt = attempts.find((a) => a.status === "IN_PROGRESS");
      const isUpcoming = Boolean(exam.openAt && now < exam.openAt);
      const isClosedByTime = Boolean(exam.closeAt && now >= exam.closeAt);
      const isClosed = exam.status === "CLOSED" || isClosedByTime;
      const exhaustedAttempts = submittedAttempts.length >= exam.maxAttempts && !activeAttempt;

      let category: "OPEN" | "UPCOMING" | "CLOSED" | "COMPLETED" = "OPEN";
      if (isUpcoming && !isClosed) {
        category = "UPCOMING";
      } else if (isClosed) {
        category = submittedAttempts.length > 0 ? "COMPLETED" : "CLOSED";
      } else if (exhaustedAttempts) {
        category = "COMPLETED";
      } else {
        category = "OPEN";
      }

      const bestScore = submittedAttempts
        .map((a) => a.score)
        .filter((s): s is number => s !== null)
        .reduce<number | null>((max, cur) => (max === null || cur > max ? cur : max), null);

      return {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        language: exam.language,
        description: exam.description,
        coverImageUrl: resolveExamCoverUrl(exam),
        creatorName: exam.creator.fullName,
        classNames: exam.allowedClasses.map((ac) => ac.class.code),
        durationMinutes: exam.durationMinutes,
        maxAttempts: exam.maxAttempts,
        displayMode: exam.displayMode,
        revealMode: exam.revealMode,
        antiCheatMode: exam.antiCheatMode,
        blockCopyPaste: exam.blockCopyPaste,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleChoices: exam.shuffleChoices,
        isMiniTest: exam.isMiniTest,
        openAt: exam.openAt,
        closeAt: exam.closeAt,
        status: exam.status,
        shareCode: exam.shareCode,
        questionCount: exam._count.questions,
        attemptsUsed: submittedAttempts.length,
        activeAttemptId: activeAttempt?.id ?? null,
        bestScore,
        hasCompleted: submittedAttempts.length > 0,
        canStart: !isUpcoming && !isClosed && (!exhaustedAttempts || Boolean(activeAttempt)),
        category,
      };
    })
  );

  return NextResponse.json({ exams: formatted });
}
