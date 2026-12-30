import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { canTeacherManageExam } from "@/lib/exam-access";
import {
  ChoiceLabel,
  MatchingPairItem,
  ParsedQuestion,
} from "@/lib/parsers/types";
import { buildDefaultSectionsForTypes } from "@/lib/exam-sections";
import { TeacherExamEditClient } from "@/components/TeacherExamEditClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Chỉnh sửa Bài kiểm tra",
  description: "Chỉnh sửa câu hỏi, đáp án, thời gian và lớp áp dụng cho bài kiểm tra.",
  canonicalPath: "/teacher/exams",
  noIndex: true,
});

export default async function TeacherExamEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ questionId?: string; questionOrder?: string }>;
}) {
  const [user, { id }, resolvedSearch] = await Promise.all([
    requireRole(["TEACHER", "ADMIN"]),
    params,
    searchParams,
  ]);

  const access = await canTeacherManageExam({
    userId: user.id,
    role: user.role,
    examId: id,
  });
  if (!access.allowed) {
    redirect("/forbidden");
  }

  const [exam, classes, students] = await Promise.all([
    prisma.exam.findUnique({
      where: { id },
      include: {
        allowedClasses: true,
        allowedStudents: true,
        sections: { orderBy: { orderIndex: "asc" } },
        questions: {
          orderBy: { orderIndex: "asc" },
          include: { choices: { orderBy: { orderIndex: "asc" } } },
        },
        _count: { select: { attempts: true } },
      },
    }),
    prisma.class.findMany({
      where: user.role === "ADMIN" ? undefined : { teacherId: user.id },
      orderBy: { code: "asc" },
      include: {
        _count: {
          select: {
            enrollments: {
              where: {
                approvalStatus: "APPROVED",
                student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
              },
            },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        status: "ACTIVE",
        isTestAccount: false,
        deletedAt: null,
        ...(user.role === "ADMIN"
          ? {}
          : {
              enrollments: {
                some: {
                  approvalStatus: "APPROVED",
                  class: { teacherId: user.id },
                },
              },
            }),
      },
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true },
    }),
  ]);

  if (!exam) notFound();
  if (exam.deletedAt) {
    redirect("/teacher/exams?tab=trash");
  }

  const initialQuestions: ParsedQuestion[] = exam.questions.map((q) => ({
    index: q.orderIndex,
    sourceLabel: `Câu ${q.orderIndex}`,
    questionType: q.questionType,
    importCategory: q.questionType,
    readingPassage: q.readingPassage || "",
    content: q.content,
    choices: q.choices.map((c) => ({
      label: c.label as ChoiceLabel,
      content: c.content,
    })),
    correctOption: (q.correctOptionLabel as ChoiceLabel | null) ?? null,
    essaySubtype: q.essaySubtype,
    essayPromptHint: q.essayPromptHint || "",
    essaySampleAnswer: q.essaySampleAnswer || "",
    essayAcceptableAnswers: Array.isArray(q.essayAcceptableAnswers)
      ? (q.essayAcceptableAnswers as string[])
      : [],
    matchingPairs: Array.isArray(q.matchingPairs)
      ? (q.matchingPairs as unknown as MatchingPairItem[])
      : [],
    audioFileName: q.audioFileName,
    audioFileKey: q.audioFileKey,
    audioFileSize: q.audioFileSize,
    audioMimeType: q.audioMimeType,
    imageFileName: q.imageFileName,
    imageFileKey: q.imageFileKey,
    imageFileSize: q.imageFileSize,
    imageMimeType: q.imageMimeType,
    explanation: q.explanation || "",
    errors: [],
  }));

  const initialSections =
    exam.sections.length > 0
      ? exam.sections.map((s) => ({
          type: s.type,
          title: s.title,
          instructions: s.instructions || undefined,
          orderIndex: s.orderIndex,
          points: s.points,
        }))
      : buildDefaultSectionsForTypes(
          initialQuestions.map((q) => q.questionType)
        );

  const questionIds = exam.questions.map((q) => q.id);
  const targetQuestionId = (resolvedSearch.questionId || "").trim();
  const targetOrderRaw = Number(resolvedSearch.questionOrder);
  const targetOrder =
    Number.isFinite(targetOrderRaw) && targetOrderRaw > 0
      ? Math.floor(targetOrderRaw)
      : null;

  let focusQuestionIndex: number | null = null;
  if (targetQuestionId) {
    const idxById = exam.questions.findIndex((q) => q.id === targetQuestionId);
    if (idxById >= 0) focusQuestionIndex = idxById;
  }
  if (focusQuestionIndex === null && targetOrder !== null) {
    const idxByOrder = exam.questions.findIndex(
      (q) => q.orderIndex === targetOrder
    );
    if (idxByOrder >= 0) {
      focusQuestionIndex = idxByOrder;
    } else if (targetOrder - 1 >= 0 && targetOrder - 1 < exam.questions.length) {
      focusQuestionIndex = targetOrder - 1;
    }
  }

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">
                Cài đặt & câu hỏi: {exam.title}
              </h1>
              {!access.canEdit && (
                <span
                  data-testid="exam-readonly-badge"
                  className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700"
                >
                  Chỉ xem
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Mã bài: <code className="font-mono font-bold">{exam.shareCode}</code>{" "}
              · {exam.questions.length} câu hỏi · {exam._count.attempts} lượt đã làm
            </p>
          </div>
        </div>

        <TeacherExamEditClient
          exam={{
            id: exam.id,
            title: exam.title,
            subject: exam.subject,
            language: exam.language,
            description: exam.description || "",
            coverImageUrl: exam.coverImageUrl || null,
            durationMinutes: exam.durationMinutes,
            maxAttempts: exam.maxAttempts,
            displayMode: exam.displayMode,
            revealMode: exam.revealMode,
            shuffleQuestions: exam.shuffleQuestions,
            shuffleChoices: exam.shuffleChoices,
            allowPremiumShuffle: exam.allowPremiumShuffle,
            antiCheatMode:
              (exam.antiCheatMode as "WARN_ONLY" | "AUTO_SUBMIT_3" | "OFF") ||
              "WARN_ONLY",
            blockCopyPaste: exam.blockCopyPaste,
            openAt: exam.openAt ? exam.openAt.toISOString() : "",
            closeAt: exam.closeAt ? exam.closeAt.toISOString() : "",
            status: exam.status,
            isMiniTest: exam.isMiniTest,
            updatedAt: exam.updatedAt.toISOString(),
            allowedClassIds: exam.allowedClasses.map((c) => c.classId),
            allowedStudentIds: exam.allowedStudents.map((s) => s.studentId),
            attemptCount: exam._count.attempts,
          }}
          initialQuestions={initialQuestions}
          questionIds={questionIds}
          focusQuestionIndex={focusQuestionIndex}
          initialSections={initialSections}
          classes={classes.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            studentCount: c._count.enrollments,
          }))}
          allStudents={students}
          canEdit={access.canEdit}
        />
      </main>
    </div>
  );
}
