import type { QuestionKind } from "@/lib/parsers/types";
import type { NormalizedStudentExamItem } from "@/lib/student-exams-data";

export const SKILL_NAV_ORDER: QuestionKind[] = [
  "MULTIPLE_CHOICE",
  "READING",
  "ESSAY",
  "LISTENING",
  "MATCHING",
];

export interface SkillNavMetaItem {
  key: QuestionKind;
  label: string;
  englishHint: string;
  iconColor: string;
  softActiveHint: string;
}

export const SKILL_NAV_META: Record<QuestionKind, SkillNavMetaItem> = {
  MULTIPLE_CHOICE: {
    key: "MULTIPLE_CHOICE",
    label: "Trắc nghiệm",
    englishHint: "Multiple Choice",
    iconColor: "text-blue-600",
    softActiveHint: "bg-blue-700 border-blue-700 ring-blue-300/80",
  },
  READING: {
    key: "READING",
    label: "Bài đọc",
    englishHint: "Reading",
    iconColor: "text-emerald-600",
    softActiveHint: "bg-emerald-700 border-emerald-700 ring-emerald-300/80",
  },
  ESSAY: {
    key: "ESSAY",
    label: "Tự luận",
    englishHint: "Writing",
    iconColor: "text-violet-600",
    softActiveHint: "bg-violet-700 border-violet-700 ring-violet-300/80",
  },
  LISTENING: {
    key: "LISTENING",
    label: "Bài nghe",
    englishHint: "Listening",
    iconColor: "text-amber-600",
    softActiveHint: "bg-amber-600 border-amber-600 ring-amber-300/80",
  },
  MATCHING: {
    key: "MATCHING",
    label: "Nối cặp",
    englishHint: "Matching",
    iconColor: "text-cyan-600",
    softActiveHint: "bg-cyan-700 border-cyan-700 ring-cyan-300/80",
  },
};

export interface StudentSkillNavExamSummary {
  id: string;
  title: string;
  shareCode: string;
  group: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED";
  isBatchExpired?: boolean;
  questionCount: number;
  questionCountsByType: Partial<Record<QuestionKind, number>>;
  activeAttemptId: string | null;
  submittedCount: number;
  maxAttempts: number;
  durationMinutes: number;
  revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
  assignedClassIds: string[];
  canStart: boolean;
}

export interface StudentSkillNavGroup {
  key: QuestionKind;
  label: string;
  englishHint: string;
  iconColor: string;
  questionCount: number;
  exams: StudentSkillNavExamSummary[];
  primaryExam: StudentSkillNavExamSummary;
  hasActiveAttempt: boolean;
}

export function parseQuestionKindParam(
  raw: string | string[] | undefined | null
): QuestionKind | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val) return null;
  const upper = val.trim().toUpperCase();
  if (
    upper === "MULTIPLE_CHOICE" ||
    upper === "READING" ||
    upper === "ESSAY" ||
    upper === "LISTENING" ||
    upper === "MATCHING"
  ) {
    return upper;
  }
  return null;
}

export function toSkillNavExamSummary(
  exam: NormalizedStudentExamItem
): StudentSkillNavExamSummary {
  const counts: Partial<Record<QuestionKind, number>> = {
    ...(exam.questionCountsByType ?? {}),
  };

  if (
    Object.keys(counts).length === 0 &&
    exam.questionCount > 0 &&
    exam.sectionTypes.length === 1
  ) {
    const only = exam.sectionTypes[0] as QuestionKind;
    if (SKILL_NAV_ORDER.includes(only)) {
      counts[only] = exam.questionCount;
    }
  }

  return {
    id: exam.id,
    title: exam.title,
    shareCode: exam.shareCode,
    group: exam.group,
    isBatchExpired: exam.isBatchExpired,
    questionCount: exam.questionCount,
    questionCountsByType: counts,
    activeAttemptId: exam.activeAttemptId,
    submittedCount: exam.submittedCount,
    maxAttempts: exam.maxAttempts,
    durationMinutes: exam.durationMinutes,
    revealMode: exam.revealMode,
    assignedClassIds: exam.assignedClassIds,
    canStart:
      !exam.isBatchExpired &&
      exam.group === "OPEN" &&
      exam.questionCount > 0 &&
      (Boolean(exam.activeAttemptId) || exam.submittedCount < exam.maxAttempts),
  };
}

/**
 * Thu hẹp danh sách bài ôn tập về đúng lớp học phần của bài hiện tại
 * (ví dụ học sinh học cả TA1 và TA2 thì khi đang ở trong TA1 chỉ hiện các phần của TA1).
 */
export function scopeExamsForCurrentExam(
  allExams: NormalizedStudentExamItem[],
  currentExamId: string
): StudentSkillNavExamSummary[] {
  const summaries = allExams.map(toSkillNavExamSummary);
  const current = summaries.find((e) => e.id === currentExamId);
  if (!current || current.assignedClassIds.length === 0) {
    return summaries;
  }
  const classIdSet = new Set(current.assignedClassIds);
  const scoped = summaries.filter((e) =>
    e.assignedClassIds.some((cid) => classIdSet.has(cid))
  );
  return scoped.length > 0 ? scoped : summaries;
}

const GROUP_PRIORITY: Record<StudentSkillNavExamSummary["group"], number> = {
  OPEN: 0,
  COMPLETED: 1,
  UPCOMING: 2,
  CLOSED: 3,
};

function compareExamsForSkill(
  a: StudentSkillNavExamSummary,
  b: StudentSkillNavExamSummary,
  preferredExamId?: string | null
): number {
  if (preferredExamId) {
    if (a.id === preferredExamId && b.id !== preferredExamId) return -1;
    if (b.id === preferredExamId && a.id !== preferredExamId) return 1;
  }
  const aActive = Boolean(a.activeAttemptId);
  const bActive = Boolean(b.activeAttemptId);
  if (aActive !== bActive) return aActive ? -1 : 1;

  if (a.canStart !== b.canStart) return a.canStart ? -1 : 1;

  const aSingle = Object.keys(a.questionCountsByType).length === 1;
  const bSingle = Object.keys(b.questionCountsByType).length === 1;
  if (aSingle !== bSingle) return aSingle ? -1 : 1;

  const pDiff = GROUP_PRIORITY[a.group] - GROUP_PRIORITY[b.group];
  if (pDiff !== 0) return pDiff;

  return a.title.localeCompare(b.title, "vi");
}

export function buildSkillNavGroups(
  exams: StudentSkillNavExamSummary[],
  options?: {
    preferredExamId?: string | null;
    customOrder?: QuestionKind[];
    currentAttemptQuestionsByType?: Partial<Record<QuestionKind, number>>;
  }
): StudentSkillNavGroup[] {
  const orderBase =
    options?.customOrder && options.customOrder.length > 0
      ? [
          ...options.customOrder,
          ...SKILL_NAV_ORDER.filter((k) => !options.customOrder!.includes(k)),
        ]
      : SKILL_NAV_ORDER;

  const uniqueOrder = Array.from(new Set(orderBase));
  const groups: StudentSkillNavGroup[] = [];

  for (const key of uniqueOrder) {
    const meta = SKILL_NAV_META[key];
    const matching = exams
      .filter((ex) => (ex.questionCountsByType[key] ?? 0) > 0)
      .sort((a, b) => compareExamsForSkill(a, b, options?.preferredExamId));

    let totalQuestions = matching.reduce(
      (sum, ex) => sum + (ex.questionCountsByType[key] ?? 0),
      0
    );

    const attemptCountOverride =
      options?.currentAttemptQuestionsByType?.[key] ?? 0;
    if (totalQuestions === 0 && attemptCountOverride > 0) {
      totalQuestions = attemptCountOverride;
    }

    if (totalQuestions <= 0) continue;

    const fallbackPrimary: StudentSkillNavExamSummary = matching[0] ?? {
      id: options?.preferredExamId || `current-${key}`,
      title: meta.label,
      shareCode: "",
      group: "OPEN",
      questionCount: totalQuestions,
      questionCountsByType: { [key]: totalQuestions },
      activeAttemptId: null,
      submittedCount: 0,
      maxAttempts: 3,
      durationMinutes: 120,
      revealMode: "EXAM_AFTER_SUBMIT",
      assignedClassIds: [],
      canStart: true,
    };

    groups.push({
      key,
      label: meta.label,
      englishHint: meta.englishHint,
      iconColor: meta.iconColor,
      questionCount: totalQuestions,
      exams: matching.length > 0 ? matching : [fallbackPrimary],
      primaryExam: fallbackPrimary,
      hasActiveAttempt: matching.some((ex) => Boolean(ex.activeAttemptId)),
    });
  }

  return groups;
}
