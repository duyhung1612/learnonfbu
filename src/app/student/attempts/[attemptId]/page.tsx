import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import {
  buildActiveAttemptRunnerData,
  finalizeAttempt,
} from "@/lib/attempt-service";
import { StudentExamRunner } from "@/components/StudentExamRunner";

export const dynamic = "force-dynamic";

export default async function StudentAttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const { attemptId } = await params;

  const base = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      status: true,
      expiresAt: true,
      exam: { select: { deletedAt: true } },
    },
  });

  if (!base) notFound();
  if (base.studentId !== user.id) redirect("/forbidden");
  if (base.status === "IN_PROGRESS" && base.exam.deletedAt) redirect("/student");

  const now = new Date();
  if (base.status === "IN_PROGRESS" && now >= base.expiresAt) {
    await finalizeAttempt(base.id, "AUTO_SUBMITTED");
    redirect(`/student/attempts/${base.id}/result`);
  }

  if (base.status !== "IN_PROGRESS") {
    redirect(`/student/attempts/${base.id}/result`);
  }

  const initialAttempt = await buildActiveAttemptRunnerData(attemptId);
  if (!initialAttempt) {
    redirect(`/student/attempts/${attemptId}/result`);
  }

  return <StudentExamRunner initialAttempt={initialAttempt} />;
}
