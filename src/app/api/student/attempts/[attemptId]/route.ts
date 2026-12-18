import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  buildActiveAttemptRunnerData,
  finalizeAttempt,
} from "@/lib/attempt-service";
import { isAttemptHardExpired } from "@/lib/grading";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { attemptId } = await context.params;
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      exam: { select: { deletedAt: true } },
    },
  });

  if (!attempt || attempt.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy lượt làm bài." },
      { status: 404 }
    );
  }

  if (attempt.studentId !== guard.user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập lượt làm bài của người khác." },
      { status: 403 }
    );
  }

  if (attempt.status === "IN_PROGRESS" && attempt.exam.deletedAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra này đã được giảng viên chuyển vào thùng rác." },
      { status: 403 }
    );
  }

  const now = new Date();
  if (isAttemptHardExpired(attempt, now)) {
    const finalized = await finalizeAttempt(attempt.id, "AUTO_SUBMITTED");
    return NextResponse.json({
      finished: true,
      attemptId: finalized?.id ?? attempt.id,
    });
  }

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({
      finished: true,
      attemptId: attempt.id,
    });
  }

  const runnerData = await buildActiveAttemptRunnerData(attemptId);
  if (!runnerData) {
    return NextResponse.json({
      finished: true,
      attemptId: attempt.id,
    });
  }

  return NextResponse.json({
    finished: false,
    attempt: runnerData,
  });
}
