import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  buildActiveAttemptRunnerData,
  finalizeAttempt,
} from "@/lib/attempt-service";
import { isAttemptHardExpired } from "@/lib/grading";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import {
  parseQuestionKindParam,
  parseUnitKeyParam,
  scopeExamsForCurrentExam,
} from "@/lib/student-skill-nav";
import { StudentExamRunner } from "@/components/StudentExamRunner";
import {
  AVATAR_ITEM_BY_KEY,
  resolveEffectiveEquippedCharacter,
} from "@/lib/avatar-shop";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Làm bài kiểm tra",
  description: "Giao diện làm bài kiểm tra trực tuyến trên Learn on FBU.",
  canonicalPath: "/student",
  noIndex: true,
});

export default async function StudentAttemptPage({
  params,
  searchParams,
}: {
  params: Promise<{ attemptId: string }>;
  searchParams: Promise<{ section?: string; unit?: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const [{ attemptId }, resolvedSearch] = await Promise.all([
    params,
    searchParams,
  ]);

  const base = await prisma.attempt.findUnique({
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

  if (!base || base.deletedAt) notFound();
  if (base.studentId !== user.id) redirect("/forbidden");
  if (base.status === "IN_PROGRESS" && base.exam.deletedAt) redirect("/student");

  const now = new Date();
  if (isAttemptHardExpired(base, now)) {
    await finalizeAttempt(base.id, "AUTO_SUBMITTED");
    redirect(`/student/attempts/${base.id}/result`);
  }

  if (base.status !== "IN_PROGRESS") {
    redirect(`/student/attempts/${base.id}/result`);
  }

  const [initialAttempt, catalogData, studentProfile] = await Promise.all([
    buildActiveAttemptRunnerData(attemptId),
    loadStudentClassesAndExams({
      studentId: user.id,
      isPremium: user.isPremium,
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { equippedCharacter: true, gender: true, isPremium: true },
    }),
  ]);
  if (!initialAttempt) {
    redirect(`/student/attempts/${attemptId}/result`);
  }

  const effectiveCharacter = resolveEffectiveEquippedCharacter(
    studentProfile?.equippedCharacter,
    studentProfile?.gender ?? "MALE",
    { allowPremiumItems: Boolean(studentProfile?.isPremium) }
  );
  const petItem = AVATAR_ITEM_BY_KEY.get(effectiveCharacter.pet);

  const courseNavExams = scopeExamsForCurrentExam(
    catalogData.exams,
    initialAttempt.exam.id
  );
  const requestedSection = parseQuestionKindParam(resolvedSearch.section);
  const initialSection =
    requestedSection &&
    initialAttempt.questions.some((q) => q.questionType === requestedSection)
      ? requestedSection
      : null;

  const requestedUnit = parseUnitKeyParam(resolvedSearch.unit);
  const initialUnit =
    requestedUnit &&
    initialAttempt.questions.some((q) => q.unitKey === requestedUnit)
      ? requestedUnit
      : null;

  return (
    <StudentExamRunner
      initialAttempt={initialAttempt}
      courseExams={courseNavExams}
      initialSection={initialSection}
      initialUnit={initialUnit}
      equippedPetKey={effectiveCharacter.pet}
      equippedPetName={petItem?.name || "Thú cưng đồng hành"}
    />
  );
}
