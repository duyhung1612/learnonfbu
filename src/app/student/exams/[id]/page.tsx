import Link from "next/link";
import { redirect } from "next/navigation";
import {
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileCode2,
  GraduationCap,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  UserCheck,
  Zap,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { canStudentAccessExam } from "@/lib/exam-access";
import { getStudentExtraAttemptsForExam } from "@/lib/batch-access";
import {
  formatDailyExhaustedMessage,
  summarizeDailyAttempts,
} from "@/lib/daily-attempts";
import { finalizeAttempt } from "@/lib/attempt-service";
import { formatDuration } from "@/lib/grading";
import { resolveExamCoverUrl } from "@/lib/exam-cover";
import { withDisplayOrders } from "@/lib/student-order";
import {
  getAntiCheatModeLabel,
  getExamPublishStatusLabel,
  getRevealModeMeta,
} from "@/lib/exam-meta";
import {
  buildDefaultSectionsForTypes,
  rebalanceSectionsTo10,
} from "@/lib/exam-sections";
import { StudentExamStartButton } from "@/components/StudentExamStartButton";
import { StudentPinnedSkillBar } from "@/components/StudentPinnedSkillBar";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import {
  extractUnitFromExamTitle,
  parseQuestionKindParam,
  parseUnitKeyParam,
  scopeExamsForCurrentExam,
  SKILL_NAV_ORDER,
} from "@/lib/student-skill-nav";
import type { QuestionKind } from "@/lib/parsers/types";
import {
  StudentClassmatesProgress,
  type ClassmateProgressRow,
  type ExamClassParticipationGroup,
} from "@/components/StudentClassmatesProgress";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Chi tiết bài kiểm tra",
  description: "Xem cấu trúc đề, thời gian làm bài và bắt đầu lượt thi trên Learn on FBU.",
  canonicalPath: "/student",
  noIndex: true,
});

export default async function StudentExamDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string; unit?: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams]);

  const access = await canStudentAccessExam({
    studentId: user.id,
    examId: id,
  });

  if ((!access.allowed && !access.expiredByBatch) || !access.exam) {
    redirect("/forbidden");
  }

  const expiredByBatch = Boolean(access.expiredByBatch);
  const exam = access.exam;
  const now = new Date();
  const [
    examMeta,
    questionCount,
    examSections,
    questionTypesRaw,
    rawAttempts,
    myEnrollments,
    bonusAttempts,
    catalogData,
  ] = await Promise.all([
    prisma.exam.findUnique({
      where: { id: exam.id },
      select: {
        creator: { select: { fullName: true } },
        allowedClasses: {
          select: { class: { select: { id: true, code: true, name: true } } },
          orderBy: { class: { code: "asc" } },
        },
        allowedStudents: {
          select: { studentId: true },
        },
      },
    }),
    prisma.question.count({ where: { examId: exam.id } }),
    prisma.examSection.findMany({
      where: { examId: exam.id },
      orderBy: { orderIndex: "asc" },
      select: { id: true, type: true, title: true, points: true },
    }),
    prisma.question.groupBy({
      by: ["questionType"],
      where: { examId: exam.id },
      _count: { _all: true },
    }),
    prisma.attempt.findMany({
      where: { studentId: user.id, examId: exam.id, deletedAt: null },
      orderBy: { attemptNumber: "desc" },
    }),
    prisma.classEnrollment.findMany({
      where: { studentId: user.id },
      orderBy: { class: { code: "asc" } },
      select: {
        classId: true,
        class: {
          select: {
            id: true,
            code: true,
            name: true,
            teacher: { select: { fullName: true } },
            enrollments: {
              where: {
                student: {
                  role: "STUDENT",
                  status: "ACTIVE",
                  isTestAccount: false,
                },
              },
              select: {
                studentOrder: true,
                student: {
                  select: {
                    id: true,
                    fullName: true,
                    username: true,
                    avatarUrl: true,
                  },
                },
              },
              orderBy: [
                { studentOrder: "asc" },
                { student: { fullName: "asc" } },
              ],
            },
          },
        },
      },
    }),
    getStudentExtraAttemptsForExam(user.id, exam.id, prisma, now),
    loadStudentClassesAndExams({
      studentId: user.id,
      isPremium: user.isPremium,
    }),
  ]);

  const resolvedSections =
    examSections.length > 0
      ? examSections
      : rebalanceSectionsTo10(
          buildDefaultSectionsForTypes(
            questionTypesRaw.map((q) => q.questionType)
          )
        ).map((s, idx) => ({
          id: `fallback-${s.type}-${idx}`,
          type: s.type,
          title: s.title,
          points: s.points,
        }));

  const attempts = await Promise.all(
    rawAttempts.map(async (att) => {
      if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
        const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
        return fin ?? att;
      }
      return att;
    })
  );

  const activeAttempt = attempts.find((a) => a.status === "IN_PROGRESS");
  const submittedAttempts = attempts.filter((a) => a.status !== "IN_PROGRESS");

  const publishMeta = getExamPublishStatusLabel({
    status: exam.status,
    openAt: exam.openAt,
    closeAt: exam.closeAt,
    now,
  });
  const revealMeta = getRevealModeMeta(exam.revealMode);
  const coverUrl = resolveExamCoverUrl({
    examId: exam.id,
    updatedAt: exam.updatedAt,
    coverImageUrl: exam.coverImageUrl,
    title: exam.title,
    subject: exam.subject,
    revealMode: exam.revealMode,
    isMiniTest: exam.isMiniTest,
  });

  const daily = summarizeDailyAttempts({
    attempts,
    baseMaxAttempts: exam.maxAttempts,
    extraAttempts: bonusAttempts,
    isPremium: user.isPremium,
    now,
  });
  const effectiveMaxAttempts = daily.dailyMaxAttempts;
  const remainingAttempts = daily.remainingToday;
  const isUpcoming = publishMeta.isUpcoming;
  const isClosed = publishMeta.isClosed;
  const exhausted = daily.exhaustedToday;

  const canStart =
    !expiredByBatch &&
    !isUpcoming &&
    !isClosed &&
    !exhausted &&
    questionCount > 0;
  let disabledReason = "";
  if (expiredByBatch) {
    disabledReason =
      access.reason ||
      "Gói học phần đợt này đã hết hạn làm bài. Bạn vẫn có thể xem lại điểm và lịch sử đã làm ở bên dưới.";
  } else if (isUpcoming && exam.openAt) {
    disabledReason = `Bài kiểm tra sẽ mở vào ${new Date(
      exam.openAt
    ).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.`;
  } else if (isClosed) {
    disabledReason = "Bài kiểm tra này đã đóng.";
  } else if (exhausted) {
    disabledReason = formatDailyExhaustedMessage(
      daily.usedToday,
      daily.dailyMaxAttempts
    );
  }

  // Xây dựng thống kê các bạn cùng lớp của sinh viên
  const examAssignedClassIds = new Set(
    (examMeta?.allowedClasses || []).map((c) => c.class.id)
  );
  const directTargetIds = new Set(
    (examMeta?.allowedStudents || []).map((s) => s.studentId)
  );

  const relevantEnrollments = myEnrollments.filter((enr) => {
    if (examAssignedClassIds.size > 0) {
      return examAssignedClassIds.has(enr.classId);
    }
    return enr.class.enrollments.some((m) =>
      directTargetIds.has(m.student.id)
    );
  });

  const relevantClassmateIds = Array.from(
    new Set(
      relevantEnrollments.flatMap((enr) =>
        enr.class.enrollments
          .filter(
            (m) =>
              examAssignedClassIds.size > 0 ||
              directTargetIds.has(m.student.id)
          )
          .map((m) => m.student.id)
      )
    )
  );

  const peerAttempts =
    relevantClassmateIds.length > 0
      ? await prisma.attempt.findMany({
          where: {
            examId: exam.id,
            studentId: { in: relevantClassmateIds },
            deletedAt: null,
          },
          select: {
            studentId: true,
            status: true,
            expiresAt: true,
            score: true,
            essayGradingStatus: true,
            submittedAt: true,
          },
          orderBy: { submittedAt: "desc" },
        })
      : [];

  const peerStatsByStudent = new Map<
    string,
    {
      submittedCount: number;
      hasInProgress: boolean;
      hasExpiredInProgress: boolean;
      hasPendingEssay: boolean;
      bestScore: number | null;
      latestSubmittedAt: string | null;
    }
  >();

  for (const att of peerAttempts) {
    let cur = peerStatsByStudent.get(att.studentId);
    if (!cur) {
      cur = {
        submittedCount: 0,
        hasInProgress: false,
        hasExpiredInProgress: false,
        hasPendingEssay: false,
        bestScore: null,
        latestSubmittedAt: null,
      };
      peerStatsByStudent.set(att.studentId, cur);
    }
    if (att.status === "IN_PROGRESS") {
      if (now < att.expiresAt) cur.hasInProgress = true;
      else cur.hasExpiredInProgress = true;
      continue;
    }

    cur.submittedCount += 1;
    if (!cur.latestSubmittedAt && att.submittedAt) {
      cur.latestSubmittedAt = att.submittedAt.toISOString();
    }
    const waitingEssay =
      Boolean(att.essayGradingStatus) &&
      att.essayGradingStatus !== "TEACHER_FINALIZED";
    if (waitingEssay) {
      cur.hasPendingEssay = true;
    } else if (typeof att.score === "number") {
      cur.bestScore =
        cur.bestScore === null ? att.score : Math.max(cur.bestScore, att.score);
    }
  }

  const classGroups: ExamClassParticipationGroup[] = relevantEnrollments.map(
    (enr) => {
      const membersRaw = enr.class.enrollments.filter(
        (m) =>
          examAssignedClassIds.size > 0 || directTargetIds.has(m.student.id)
      );
      const canonicalOrderMap = new Map(
        withDisplayOrders(
          membersRaw.map((m) => ({
            studentId: m.student.id,
            username: m.student.username,
            studentOrder: m.studentOrder,
          }))
        ).map((row) => [row.studentId, row.displayOrder])
      );
      // Bảo vệ quyền riêng tư: chỉ trả thống kê chung của lớp và kết quả của chính học sinh đang đăng nhập,
      // tuyệt đối không gửi danh sách tên/MSV/avatar của bạn cùng lớp xuống trình duyệt.
      const finalizedScores: number[] = [];
      let completedStudents = 0;
      let inProgressStudents = 0;
      for (const m of membersRaw) {
        const st = peerStatsByStudent.get(m.student.id);
        if (st && st.submittedCount > 0) completedStudents += 1;
        else if (st && st.hasInProgress) inProgressStudents += 1;
        if (st && st.bestScore !== null) finalizedScores.push(st.bestScore);
      }
      const avgClassScore =
        finalizedScores.length > 0
          ? Number(
              (
                finalizedScores.reduce((acc, s) => acc + s, 0) /
                finalizedScores.length
              ).toFixed(2)
            )
          : null;

      const selfMember = membersRaw.find((m) => m.student.id === user.id);
      const members: ClassmateProgressRow[] = selfMember
        ? (() => {
            const st = peerStatsByStudent.get(selfMember.student.id);
            return [
              {
                studentId: "self",
                fullName: selfMember.student.fullName,
                username: selfMember.student.username,
                avatarUrl: null,
                studentOrder: selfMember.studentOrder,
                displayOrder:
                  canonicalOrderMap.get(selfMember.student.id) ??
                  selfMember.studentOrder ??
                  null,
                isCurrentUser: true,
                submittedCount: st?.submittedCount ?? 0,
                hasInProgress: st?.hasInProgress ?? false,
                hasExpiredInProgress: st?.hasExpiredInProgress ?? false,
                hasPendingEssay: st?.hasPendingEssay ?? false,
                bestScore: st?.bestScore ?? null,
                latestSubmittedAt: st?.latestSubmittedAt ?? null,
              },
            ];
          })()
        : [];

      return {
        classId: enr.class.id,
        classCode: enr.class.code,
        className: enr.class.name,
        teacherName: null,
        totalStudents: membersRaw.length,
        completedStudents,
        inProgressStudents,
        avgClassScore,
        members,
      };
    }
  );

  const assignedClassList = examMeta?.allowedClasses.map((c) => c.class) || [];
  const courseNavExams = scopeExamsForCurrentExam(catalogData.exams, exam.id);
  const presentExamTypes = SKILL_NAV_ORDER.filter((t) =>
    questionTypesRaw.some((qt) => qt.questionType === t && qt._count._all > 0)
  );
  const examCountsByType: Partial<Record<QuestionKind, number>> = {};
  for (const qt of questionTypesRaw) {
    if (qt._count._all > 0) {
      examCountsByType[qt.questionType as QuestionKind] = qt._count._all;
    }
  }
  const requestedSection = parseQuestionKindParam(resolvedSearch.section);
  const requestedUnit = parseUnitKeyParam(resolvedSearch.unit);
  const currentCourseExam = courseNavExams.find((ex) => ex.id === exam.id);
  const examTitleUnitKey =
    extractUnitFromExamTitle(exam.title)?.unitKey ?? null;
  const distinctTitleUnits = new Set(
    courseNavExams
      .map((ex) => extractUnitFromExamTitle(ex.title)?.unitKey)
      .filter((k): k is string => Boolean(k))
  );
  const matchedInternalUnit = requestedUnit
    ? currentCourseExam?.unitSummaries?.find((u) => u.unitKey === requestedUnit)
    : undefined;
  const validRequestedUnit =
    matchedInternalUnit || (requestedUnit && examTitleUnitKey === requestedUnit)
      ? requestedUnit
      : null;
  const activeUnitKey: string | null =
    validRequestedUnit ??
    (distinctTitleUnits.size >= 2 ? examTitleUnitKey : null);

  let activeSkillKey: QuestionKind | null =
    requestedSection && presentExamTypes.includes(requestedSection)
      ? requestedSection
      : presentExamTypes[0] ?? null;

  if (
    matchedInternalUnit &&
    (!activeSkillKey ||
      (matchedInternalUnit.questionCountsByType[activeSkillKey] ?? 0) === 0)
  ) {
    const firstUnitSkill = presentExamTypes.find(
      (t) => (matchedInternalUnit.questionCountsByType[t] ?? 0) > 0
    );
    if (firstUnitSkill) {
      activeSkillKey = firstUnitSkill;
    }
  }

  const personalStatusLabel = activeAttempt
    ? "Đang làm dở"
    : exhausted
    ? "Hết lượt hôm nay · Mai làm tiếp"
    : daily.usedToday > 0
    ? `Hôm nay: ${daily.usedToday}/${daily.dailyMaxAttempts} lượt`
    : submittedAttempts.length > 0
    ? `Đã làm ${submittedAttempts.length} lượt trước đó`
    : "Chưa làm";

  const advancedFeatures = [
    {
      label: "Xáo trộn câu hỏi",
      enabled: exam.shuffleQuestions,
      enabledText: "Có bật",
      disabledText: "Không",
      icon: Shuffle,
    },
    {
      label: "Xáo trộn đáp án",
      enabled: exam.shuffleChoices,
      enabledText: "Có bật",
      disabledText: "Không",
      icon: Shuffle,
    },
    {
      label: "Tắt Copy/Paste & chuột phải lúc thi",
      enabled: exam.blockCopyPaste,
      enabledText: "Đang bật",
      disabledText: "Không tắt",
      icon: Lock,
    },
    {
      label: "Đánh dấu Mini Test (tích chuỗi nhanh)",
      enabled: exam.isMiniTest,
      enabledText: "Có (Tích chuỗi nhanh)",
      disabledText: "Không",
      icon: Zap,
    },
  ];

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6 space-y-5">
        {courseNavExams.length > 0 && (
          <StudentPinnedSkillBar
            exams={courseNavExams}
            activeSkillKey={activeSkillKey}
            activeUnitKey={activeUnitKey}
            currentExamId={exam.id}
            preferredExamId={exam.id}
            currentAttemptQuestionsByType={examCountsByType}
          />
        )}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Banner Ảnh bìa bài kiểm tra */}
          <div className="relative h-40 sm:h-52 w-full overflow-hidden bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverUrl}
              alt={`Ảnh bìa: ${exam.title}`}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/40" />

            <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-slate-900">
                  {exam.subject}
                </span>
                {exam.language !== exam.subject && (
                  <span className="rounded-full bg-slate-900/75 px-3 py-1 text-xs font-semibold text-white">
                    {exam.language}
                  </span>
                )}
                {exam.isMiniTest && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-slate-900/85 px-3 py-1 text-xs font-extrabold text-amber-300">
                    <Zap className="h-3.5 w-3.5" />
                    Mini Test
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/student/classes"
                  className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-white"
                >
                  ← Lớp học
                </Link>
                <Link
                  href="/student"
                  className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-white"
                >
                  ← Quay lại danh sách bài
                </Link>
              </div>
            </div>

            <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200 mb-1.5">
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-900/80 px-2.5 py-0.5 font-mono font-bold text-sky-300">
                  <FileCode2 className="h-3.5 w-3.5" />
                  Mã bài: {exam.shareCode}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${publishMeta.tone}`}
                >
                  {publishMeta.label}
                </span>
              </div>
              <h1 className="text-xl font-bold text-white sm:text-2xl">
                {exam.title}
              </h1>
            </div>
          </div>

          <div className="p-4 sm:p-8 space-y-5 sm:space-y-6">
            <div
              className={
                canStart
                  ? "rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5"
                  : "pt-1"
              }
            >
              <StudentExamStartButton
                examId={exam.id}
                hasActiveAttempt={Boolean(activeAttempt)}
                canStart={canStart}
                disabledReason={disabledReason}
                exhausted={exhausted}
                expiredByBatch={expiredByBatch}
                dailyMaxAttempts={daily.dailyMaxAttempts}
                attemptsUsedToday={daily.usedToday}
                remainingAttemptsToday={daily.remainingToday}
                isPremium={user.isPremium}
                initialSection={activeSkillKey}
                initialUnit={matchedInternalUnit ? matchedInternalUnit.unitKey : null}
              />
            </div>
            {/* Thuộc lớp & Mô tả */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <GraduationCap className="h-4 w-4 text-blue-600" />
                  <span>Bài thuộc lớp học phần</span>
                </div>
                {assignedClassList.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {assignedClassList.map((c) => (
                      <span
                        key={c.id}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800"
                      >
                        <strong>{c.code}</strong> — {c.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-slate-700">
                    Giao trực tiếp cho danh sách sinh viên được chỉ định
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                <div className="text-xs font-bold text-slate-600">
                  Mô tả bài kiểm tra
                </div>
                <p className="text-sm text-slate-700">
                  {exam.description && exam.description.trim()
                    ? exam.description
                    : "Không có mô tả thêm từ giảng viên."}
                </p>
              </div>
            </div>

            {/* Các chỉ số chính */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
              <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <BookOpenCheck className="h-4 w-4 shrink-0 text-blue-600" />
                  <span>Số lượng câu hỏi</span>
                </div>
                <div className="mt-1 text-base font-bold text-slate-900 sm:text-lg">
                  {questionCount} câu hỏi
                </div>
              </div>

              <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>Thời gian làm bài</span>
                </div>
                <div className="mt-1 text-base font-bold text-slate-900 sm:text-lg">
                  {exam.durationMinutes} phút
                </div>
              </div>

              <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Lượt làm bài hôm nay</span>
                  </span>
                  {user.isPremium && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      ★ Premium
                    </span>
                  )}
                </div>
                <div className="mt-1 text-base font-bold text-slate-900 sm:text-lg">
                  {daily.usedToday} / {effectiveMaxAttempts} lượt
                </div>
                <div
                  className={`mt-0.5 text-[11px] font-semibold sm:text-xs ${
                    remainingAttempts === 0
                      ? "text-rose-700"
                      : remainingAttempts === 1
                      ? "text-amber-700"
                      : "text-emerald-700"
                  }`}
                >
                  {remainingAttempts === 0
                    ? "Hết lượt hôm nay · Reset 00:00 ngày mai"
                    : `Còn lại hôm nay: ${remainingAttempts} lượt`}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500 sm:text-[11px]">
                  Tự reset 00:00 giờ VN mỗi ngày · Không cộng dồn
                </div>
              </div>

              <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <UserCheck className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span>Trạng thái của bạn</span>
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900 sm:text-base">
                  {personalStatusLabel}
                </div>
              </div>
            </div>

            {/* Chi tiết cấu hình: Chế độ đáp án, Chống chuyển tab, Trạng thái bài, Giờ mở/đóng */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-500">
                  <Eye className="h-3.5 w-3.5 text-blue-600" />
                  <span>Chế độ hiện đáp án</span>
                </div>
                <div className="font-bold text-slate-900">
                  {revealMeta.fullLabel}
                </div>
                <div className="text-[11px] text-slate-600">
                  {revealMeta.description}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-500">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                  <span>Chống chuyển tab khi làm bài</span>
                </div>
                <div className="font-bold text-slate-900">
                  {getAntiCheatModeLabel(exam.antiCheatMode)}
                </div>
                <div className="text-[11px] text-slate-600">
                  Cách hiển thị:{" "}
                  <strong>
                    {exam.displayMode === "ONE_BY_ONE"
                      ? "Từng câu một"
                      : "Toàn bộ câu hỏi"}
                  </strong>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-500">
                  <CalendarClock className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Lịch mở &amp; đóng bài</span>
                </div>
                <div className="text-slate-700">
                  <strong>Giờ mở:</strong>{" "}
                  {exam.openAt
                    ? new Date(exam.openAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })
                    : "Mở ngay (không giới hạn bắt đầu)"}
                </div>
                <div className="text-slate-700">
                  <strong>Giờ đóng:</strong>{" "}
                  {exam.closeAt
                    ? new Date(exam.closeAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })
                    : "Không giới hạn thời gian đóng"}
                </div>
              </div>
            </div>

            {/* Cấu trúc bài & Tính năng nâng cao */}
            {resolvedSections.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
                <span className="col-span-2 text-xs font-bold text-slate-600 sm:col-span-1">
                  Cấu trúc bài:
                </span>
                {resolvedSections.map((sec) => (
                  <span
                    key={sec.id}
                    className="inline-flex items-center justify-center truncate rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center text-xs font-semibold text-slate-700 sm:rounded-full sm:px-3 sm:py-1"
                  >
                    {sec.title}: <strong className="ml-1">{sec.points}đ</strong>
                  </span>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Các tính năng nâng cao được sử dụng trong bài
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {advancedFeatures.map((feat) => {
                  const IconComp = feat.icon;
                  return (
                    <div
                      key={feat.label}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        feat.enabled
                          ? "border-blue-200 bg-blue-50/70 text-blue-950"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <IconComp
                          className={`h-3.5 w-3.5 shrink-0 ${
                            feat.enabled ? "text-blue-600" : "text-slate-400"
                          }`}
                        />
                        <span>{feat.label}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          feat.enabled
                            ? "bg-blue-700 text-white"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {feat.enabled ? feat.enabledText : feat.disabledText}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-950">
              <strong>Chế độ bài:</strong> {revealMeta.fullLabel} —{" "}
              {revealMeta.description}
            </div>

          </div>
        </div>

        {/* Tiến độ & Điểm của các bạn trong lớp */}
        {classGroups.length > 0 && (
          <StudentClassmatesProgress
            groups={classGroups}
            viewerIsTestAccount={user.isTestAccount}
          />
        )}

        {submittedAttempts.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Các lượt làm trước của bạn</span>
            </h2>
            <div className="divide-y divide-slate-100">
              {submittedAttempts.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      Lần {att.attemptNumber} ·{" "}
                      {att.essayGradingStatus &&
                      att.essayGradingStatus !== "TEACHER_FINALIZED" ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Chờ giáo viên chấm &amp; chốt Tự luận
                        </span>
                      ) : (
                        <>
                          <span className="text-blue-700">
                            {att.score ?? 0}/10 điểm
                          </span>{" "}
                          ({att.correctCount ?? 0}/{att.totalQuestions} câu đúng)
                        </>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Thời gian làm: {formatDuration(att.durationSeconds)} · Nộp
                      lúc:{" "}
                      {att.submittedAt
                        ? new Date(att.submittedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "—"}
                    </div>
                  </div>
                  <Link
                    href={`/student/attempts/${att.id}/result`}
                    className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:w-auto sm:py-1.5"
                  >
                    Xem chi tiết &amp; giải thích
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
