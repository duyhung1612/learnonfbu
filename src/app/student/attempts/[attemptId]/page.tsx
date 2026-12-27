import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  buildActiveAttemptRunnerData,
  reconcileLoadedAttemptOnStudentReturn,
} from "@/lib/attempt-service";
import { loadStudentCourseNavExams } from "@/lib/student-exams-data";
import {
  parseQuestionKindParam,
  parseUnitKeyParam,
} from "@/lib/student-skill-nav";
import { StudentExamRunner } from "@/components/StudentExamRunner";
import { MobileScreenPrivacyGuard } from "@/components/MobileScreenPrivacyGuard";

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
      examId: true,
      studentId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      deletedAt: true,
      tabSwitchCount: true,
      tabSwitchLogs: true,
      exam: { select: { deletedAt: true, closeAt: true } },
    },
  });

  if (!base || base.deletedAt) notFound();
  if (base.studentId !== user.id) redirect("/forbidden");
  if (base.status === "IN_PROGRESS" && base.exam.deletedAt) redirect("/student");

  const reconciled = await reconcileLoadedAttemptOnStudentReturn(base, new Date());
  if (reconciled.finalized) {
    redirect(`/student/attempts/${base.id}/result`);
  }

  if (base.status !== "IN_PROGRESS") {
    redirect(`/student/attempts/${base.id}/result`);
  }

  const [initialAttempt, navData] = await Promise.all([
    buildActiveAttemptRunnerData(attemptId, {
      studentId: user.id,
      examId: base.examId,
    }),
    loadStudentCourseNavExams({
      studentId: user.id,
      currentExamId: base.examId,
      isPremium: user.isPremium,
    }),
  ]);
  if (!initialAttempt) {
    redirect(`/student/attempts/${attemptId}/result`);
  }

  const courseNavExams = navData.courseExams;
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
    <>
      <div data-protected-print="true">
        <StudentExamRunner
          initialAttempt={initialAttempt}
          courseExams={courseNavExams}
          initialSection={initialSection}
          initialUnit={initialUnit}
        />
      </div>
      <MobileScreenPrivacyGuard mode="exam" />
    </>
  );
}
