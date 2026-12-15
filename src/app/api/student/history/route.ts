import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";
import { canRevealFullResult } from "@/lib/grading";

export async function GET() {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const attempts = await prisma.attempt.findMany({
    where: { studentId: guard.user.id, deletedAt: null },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      examId: true,
      attemptNumber: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      submittedAt: true,
      durationSeconds: true,
      score: true,
      correctCount: true,
      totalQuestions: true,
      essayGradingStatus: true,
      exam: {
        select: {
          id: true,
          title: true,
          subject: true,
          revealMode: true,
          closeAt: true,
        },
      },
    },
  });

  const now = new Date();
  const normalized = await Promise.all(
    attempts.map(async (att) => {
      let currentStatus = att.status;
      let currentSubmittedAt = att.submittedAt;
      let currentDurationSeconds = att.durationSeconds;
      let currentScore = att.score;
      let currentCorrectCount = att.correctCount;
      let currentTotalQuestions = att.totalQuestions;
      let currentEssayGradingStatus = att.essayGradingStatus;

      if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
        const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
        if (fin) {
          currentStatus = fin.status;
          currentSubmittedAt = fin.submittedAt;
          currentDurationSeconds = fin.durationSeconds;
          currentScore = fin.score;
          currentCorrectCount = fin.correctCount;
          currentTotalQuestions = fin.totalQuestions;
          currentEssayGradingStatus = fin.essayGradingStatus;
        }
      }

      const canReveal = canRevealFullResult({
        revealMode: att.exam.revealMode,
        attemptStatus: currentStatus,
        examCloseAt: att.exam.closeAt,
        essayGradingStatus: currentEssayGradingStatus,
        now,
      });

      return {
        id: att.id,
        examId: att.examId,
        attemptNumber: att.attemptNumber,
        status: currentStatus,
        startedAt: att.startedAt,
        expiresAt: att.expiresAt,
        submittedAt: currentSubmittedAt,
        durationSeconds: currentDurationSeconds,
        score: canReveal ? currentScore : null,
        correctCount: canReveal ? currentCorrectCount : null,
        totalQuestions: currentTotalQuestions,
        essayGradingStatus: currentEssayGradingStatus,
        canRevealScore: canReveal,
        exam: {
          id: att.exam.id,
          title: att.exam.title,
          subject: att.exam.subject,
          revealMode: att.exam.revealMode,
        },
      };
    })
  );

  return NextResponse.json({ attempts: normalized });
}
