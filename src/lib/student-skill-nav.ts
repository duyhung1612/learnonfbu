import type { EssaySubtypeKind, QuestionKind } from "@/lib/parsers/types";
import { STANDARD_STUDENT_DAILY_MAX_ATTEMPTS } from "@/lib/daily-attempts";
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

export interface StudentExamUnitInfo {
  unitKey: string;
  label: string;
  sortOrder: number;
  questionCount: number;
  questionCountsByType: Partial<Record<QuestionKind, number>>;
  isExplicitUnit: boolean;
}

export interface StudentSkillNavExamSummary {
  id: string;
  title: string;
  shareCode: string;
  group: "OPEN" | "UPCOMING" | "COMPLETED" | "CLOSED";
  isBatchExpired?: boolean;
  questionCount: number;
  questionCountsByType: Partial<Record<QuestionKind, number>>;
  unitSummaries?: StudentExamUnitInfo[];
  activeAttemptId: string | null;
  submittedCount: number;
  maxAttempts: number;
  dailyMaxAttempts?: number;
  attemptsUsedToday?: number;
  remainingAttemptsToday?: number;
  dailyResetAt?: string | null;
  overLimitToday?: boolean;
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

export interface StudentUnitNavGroup {
  unitKey: string;
  label: string;
  sortOrder: number;
  questionCount: number;
  exams: StudentSkillNavExamSummary[];
  primaryExam: StudentSkillNavExamSummary;
  hasActiveAttempt: boolean;
  isInternalToExam: boolean;
  isExplicitUnit: boolean;
  availableSkills: QuestionKind[];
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

export function parseUnitKeyParam(
  raw: string | string[] | undefined | null
): string | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val) return null;
  const clean = val.trim();
  if (!clean || clean.length > 80) return null;
  return clean;
}

export function formatUnitKeyLabel(
  unitKey: string,
  exams?: Array<{ unitSummaries?: StudentExamUnitInfo[] }>
): string {
  if (exams) {
    for (const ex of exams) {
      const found = ex.unitSummaries?.find((u) => u.unitKey === unitKey);
      if (found) return found.label;
    }
  }
  const mUnit = unitKey.match(/^unit-(\d+)$/i);
  if (mUnit) return `Unit ${mUnit[1]}`;
  return unitKey;
}

export function doesExamMatchUnitKey(
  exam: { title: string; unitSummaries?: StudentExamUnitInfo[] },
  unitKey: string
): boolean {
  if (extractUnitFromExamTitle(exam.title)?.unitKey === unitKey) {
    return true;
  }
  return (exam.unitSummaries ?? []).some((u) => u.unitKey === unitKey);
}

const EXAM_TITLE_UNIT_RE =
  /\bunit\s*0*(\d{1,2})\b(?!\s*[-–—&,]\s*\d|\s+\d|\s+(?:và|to|đến)\s+\d)/i;
const EXAM_TITLE_SHORT_U_RE =
  /(?:^|[\s\-–—:|])u\s*0*(\d{1,2})(?=[\s:\-–—]|$)/i;

/**
 * Trích xuất Unit (ví dụ REVIEW UNIT 1..8) từ tiêu đề đề thi.
 * Bỏ qua tiêu đề gộp nhiều Unit (vd "Review Unit 1 5") hoặc bài theo kỹ năng không có dữ liệu Unit.
 */
export function extractUnitFromExamTitle(title: string): {
  unitKey: string;
  label: string;
  unitNumber: number;
  isExplicitUnit: boolean;
} | null {
  const clean = (title || "").trim();
  if (!clean) return null;

  const mUnit = clean.match(EXAM_TITLE_UNIT_RE);
  if (mUnit) {
    const n = Number(mUnit[1]);
    if (n > 0) {
      return {
        unitKey: `unit-${n}`,
        label: `Unit ${n}`,
        unitNumber: n,
        isExplicitUnit: true,
      };
    }
  }

  const mShortU = clean.match(EXAM_TITLE_SHORT_U_RE);
  if (mShortU) {
    const n = Number(mShortU[1]);
    if (n > 0) {
      return {
        unitKey: `unit-${n}`,
        label: `Unit ${n}`,
        unitNumber: n,
        isExplicitUnit: true,
      };
    }
  }

  return null;
}

const QUESTION_HEADER_UNIT_RE =
  /^(?:\[\s*unit\s*0*(\d{1,2})\s*\]|\(\s*unit\s*0*(\d{1,2})\s*\)|unit\s*0*(\d{1,2})\s*(?:[:.\-–—]|$))/im;
const QUESTION_BRACKET_UNIT_RE =
  /\[\s*unit\s*0*(\d{1,2})\s*\]|\(\s*unit\s*0*(\d{1,2})\s*\)/i;

export function extractExplicitUnitFromQuestionFields(q: {
  content?: string | null;
  readingPassage?: string | null;
  essayPromptHint?: string | null;
  audioFileName?: string | null;
  imageFileName?: string | null;
  explanation?: string | null;
}): { unitNumber: number; isHeader: boolean } | null {
  for (const field of [q.readingPassage, q.content, q.essayPromptHint]) {
    const text = (field || "").trim();
    if (!text) continue;
    const hm = text.match(QUESTION_HEADER_UNIT_RE);
    if (hm) {
      const n = Number(hm[1] ?? hm[2] ?? hm[3]);
      if (n > 0) return { unitNumber: n, isHeader: true };
    }
  }

  for (const field of [
    q.content,
    q.essayPromptHint,
    q.readingPassage,
    q.explanation,
  ]) {
    const text = (field || "").trim();
    if (!text) continue;
    const bm = text.match(QUESTION_BRACKET_UNIT_RE);
    if (bm) {
      const n = Number(bm[1] ?? bm[2]);
      if (n > 0) return { unitNumber: n, isHeader: false };
    }
  }

  return null;
}

export interface UnitAssignableQuestionInput {
  id: string;
  questionType: QuestionKind;
  essaySubtype?: EssaySubtypeKind | string | null;
  readingPassage?: string | null;
  content?: string | null;
  essayPromptHint?: string | null;
  explanation?: string | null;
  audioKey?: string | null;
  audioFileKey?: string | null;
  audioFileName?: string | null;
  imageFileName?: string | null;
}

export interface AssignedQuestionUnit {
  unitKey: string | null;
  unitLabel: string | null;
  unitOrder: number;
  isExplicitUnit: boolean;
}

/**
 * Chỉ gán Unit khi bản thân câu hỏi có nhãn Unit rõ ràng (vd `[Unit 1]`, `Unit 2:` >= 2 Unit khác nhau).
 * Các bài theo kỹ năng như TA1/TA2 chưa có dữ liệu Unit sẽ trả về map rỗng — không tự chia câu.
 */
export function assignQuestionUnits(
  questionsInOrderIndex: UnitAssignableQuestionInput[]
): Map<string, AssignedQuestionUnit> {
  const result = new Map<string, AssignedQuestionUnit>();
  if (questionsInOrderIndex.length === 0) return result;

  const explicitMatches = questionsInOrderIndex.map((q) =>
    extractExplicitUnitFromQuestionFields(q)
  );
  const distinctExplicitNums = new Set(
    explicitMatches
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => m.unitNumber)
  );

  if (distinctExplicitNums.size >= 2) {
    let activeHeaderNum: number | null = null;
    for (let i = 0; i < questionsInOrderIndex.length; i++) {
      const q = questionsInOrderIndex[i];
      const m = explicitMatches[i];
      if (m) {
        if (m.isHeader) activeHeaderNum = m.unitNumber;
        const unitNum = m.unitNumber;
        result.set(q.id, {
          unitKey: `unit-${unitNum}`,
          unitLabel: `Unit ${unitNum}`,
          unitOrder: unitNum,
          isExplicitUnit: true,
        });
      } else if (activeHeaderNum !== null) {
        result.set(q.id, {
          unitKey: `unit-${activeHeaderNum}`,
          unitLabel: `Unit ${activeHeaderNum}`,
          unitOrder: activeHeaderNum,
          isExplicitUnit: true,
        });
      }
    }
  }

  return result;
}

export function summarizeExamUnits(
  questionsInOrderIndex: UnitAssignableQuestionInput[]
): StudentExamUnitInfo[] {
  const unitMap = assignQuestionUnits(questionsInOrderIndex);
  if (unitMap.size === 0) return [];

  const buckets = new Map<string, StudentExamUnitInfo>();
  for (const q of questionsInOrderIndex) {
    const info = unitMap.get(q.id);
    if (!info || !info.unitKey || !info.unitLabel) continue;
    let bucket = buckets.get(info.unitKey);
    if (!bucket) {
      bucket = {
        unitKey: info.unitKey,
        label: info.unitLabel,
        sortOrder: info.unitOrder,
        questionCount: 0,
        questionCountsByType: {},
        isExplicitUnit: info.isExplicitUnit,
      };
      buckets.set(info.unitKey, bucket);
    }
    bucket.questionCount += 1;
    bucket.questionCountsByType[q.questionType] =
      (bucket.questionCountsByType[q.questionType] ?? 0) + 1;
  }

  return Array.from(buckets.values()).sort((a, b) => a.sortOrder - b.sortOrder);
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
    unitSummaries: exam.unitSummaries ?? [],
    activeAttemptId: exam.activeAttemptId,
    submittedCount: exam.submittedCount,
    maxAttempts: exam.maxAttempts,
    dailyMaxAttempts: exam.dailyMaxAttempts ?? exam.maxAttempts,
    attemptsUsedToday: exam.attemptsUsedToday ?? 0,
    remainingAttemptsToday:
      exam.remainingAttemptsToday ??
      Math.max(0, (exam.dailyMaxAttempts ?? exam.maxAttempts) - (exam.attemptsUsedToday ?? 0)),
    dailyResetAt: exam.dailyResetAt ?? null,
    overLimitToday: exam.overLimitToday ?? false,
    durationMinutes: exam.durationMinutes,
    revealMode: exam.revealMode,
    assignedClassIds: exam.assignedClassIds,
    canStart:
      !exam.isBatchExpired &&
      exam.group === "OPEN" &&
      exam.questionCount > 0 &&
      (Boolean(exam.activeAttemptId) ||
        (exam.remainingAttemptsToday ??
          Math.max(0, exam.maxAttempts - (exam.attemptsUsedToday ?? 0))) > 0),
  };
}

/**
 * Thu hẹp danh sách bài ôn tập về đúng lớp học phần của bài hiện tại
 * (ví dụ sinh viên học cả TA1 và TA2 thì khi đang ở trong TA1 chỉ hiện các phần của TA1).
 */
export function scopeSkillNavSummariesForCurrentExam(
  summaries: StudentSkillNavExamSummary[],
  currentExamId: string
): StudentSkillNavExamSummary[] {
  const current = summaries.find((e) => e.id === currentExamId);
  if (!current) {
    return summaries;
  }
  if (current.assignedClassIds.length === 0) {
    return [current];
  }
  const classIdSet = new Set(current.assignedClassIds);
  const scoped = summaries.filter((e) =>
    e.assignedClassIds.some((cid) => classIdSet.has(cid))
  );
  return scoped.length > 0 ? scoped : [current];
}

export function scopeExamsForCurrentExam(
  allExams: NormalizedStudentExamItem[],
  currentExamId: string
): StudentSkillNavExamSummary[] {
  return scopeSkillNavSummariesForCurrentExam(
    allExams.map(toSkillNavExamSummary),
    currentExamId
  );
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
    currentExamId?: string | null;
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
  const hasOpenExam =
    Boolean(options?.currentExamId) ||
    Boolean(
      options?.currentAttemptQuestionsByType &&
        Object.values(options.currentAttemptQuestionsByType).some(
          (v) => (v ?? 0) > 0
        )
    );
  const openExam = options?.currentExamId
    ? exams.find((ex) => ex.id === options.currentExamId) ?? null
    : null;

  for (const key of uniqueOrder) {
    const meta = SKILL_NAV_META[key];
    const matching = exams
      .filter((ex) => (ex.questionCountsByType[key] ?? 0) > 0)
      .sort((a, b) => compareExamsForSkill(a, b, options?.preferredExamId));

    const attemptCountOverride =
      options?.currentAttemptQuestionsByType?.[key] ?? 0;
    const openExamCount = openExam?.questionCountsByType[key] ?? 0;

    let displayQuestionCount = 0;
    if (attemptCountOverride > 0) {
      displayQuestionCount = attemptCountOverride;
    } else if (hasOpenExam) {
      if (openExamCount > 0) {
        displayQuestionCount = openExamCount;
      } else if (matching.length > 0) {
        displayQuestionCount =
          matching[0].questionCountsByType[key] ?? matching[0].questionCount;
      }
    } else {
      displayQuestionCount = matching.reduce(
        (sum, ex) => sum + (ex.questionCountsByType[key] ?? 0),
        0
      );
    }

    if (displayQuestionCount <= 0) continue;

    const fallbackPrimary: StudentSkillNavExamSummary = matching[0] ?? {
      id: options?.currentExamId || options?.preferredExamId || `current-${key}`,
      title: meta.label,
      shareCode: "",
      group: "OPEN",
      questionCount: displayQuestionCount,
      questionCountsByType: { [key]: displayQuestionCount },
      unitSummaries: [],
      activeAttemptId: null,
      submittedCount: 0,
      maxAttempts: STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
      dailyMaxAttempts: STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
      attemptsUsedToday: 0,
      remainingAttemptsToday: STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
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
      questionCount: displayQuestionCount,
      exams: matching.length > 0 ? matching : [fallbackPrimary],
      primaryExam: fallbackPrimary,
      hasActiveAttempt: matching.some((ex) => Boolean(ex.activeAttemptId)),
    });
  }

  return groups;
}

/**
 * Xây dựng danh sách nút Unit 1, Unit 2, Unit 3... nằm ngay dưới thanh nút kỹ năng:
 * - Khi học phần có các đề riêng theo Unit (vd lớp CNTT có REVIEW UNIT 1..8) hoặc đề có nhãn Unit tường minh -> hiện thanh Unit.
 * - Các bài theo kỹ năng như TA1/TA2 chưa có dữ liệu Unit -> trả về [] (không hiện thanh Unit, không tự chia câu).
 */
export function buildUnitNavGroups(
  exams: StudentSkillNavExamSummary[],
  options?: {
    activeSkillKey?: QuestionKind | null;
    currentExamId?: string | null;
    preferredExamId?: string | null;
    currentAttemptUnits?: StudentExamUnitInfo[];
  }
): StudentUnitNavGroup[] {
  const activeSkill = options?.activeSkillKey ?? null;
  const nonEmptyExams = exams.filter((ex) => ex.questionCount > 0);
  const skillFilteredExams = activeSkill
    ? nonEmptyExams.filter((ex) => (ex.questionCountsByType[activeSkill] ?? 0) > 0)
    : nonEmptyExams;
  // Khi đang mở 1 bài cụ thể (trang chi tiết / làm bài / kết quả), luôn giữ đủ tất cả Unit của lớp để chuyển qua lại tự do
  const relevantExams = options?.currentExamId
    ? nonEmptyExams
    : skillFilteredExams;

  const countForExam = (ex: StudentSkillNavExamSummary) =>
    !options?.currentExamId && activeSkill
      ? ex.questionCountsByType[activeSkill] ?? 0
      : ex.questionCount;

  // 1) Nếu đang ở trong 1 bài thi cụ thể (trang làm bài / chi tiết)
  const fallbackCurrentExam: StudentSkillNavExamSummary | null =
    options?.currentExamId
      ? exams.find((ex) => ex.id === options.currentExamId) ?? {
          id: options.currentExamId,
          title: "Bài hiện tại",
          shareCode: "",
          group: "OPEN",
          questionCount: 0,
          questionCountsByType: {},
          unitSummaries: options.currentAttemptUnits ?? [],
          activeAttemptId: null,
          submittedCount: 0,
          maxAttempts: STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
          dailyMaxAttempts: STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
          attemptsUsedToday: 0,
          remainingAttemptsToday: STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
          durationMinutes: 120,
          revealMode: "EXAM_AFTER_SUBMIT",
          assignedClassIds: [],
          canStart: true,
        }
      : null;

  const currentInternalUnits = (
    options?.currentAttemptUnits && options.currentAttemptUnits.length > 0
      ? options.currentAttemptUnits
      : fallbackCurrentExam?.unitSummaries ?? []
  )
    .map((u) => ({
      ...u,
      scopedCount: activeSkill
        ? u.questionCountsByType[activeSkill] ?? 0
        : u.questionCount,
    }))
    .filter((u) => u.scopedCount > 0);

  // Kiểm tra xem khóa học có nhiều bài kiểm tra mang nhãn Unit (REVIEW UNIT 1, Unit 2...) không
  const titledUnitEntries = relevantExams
    .map((ex) => ({
      exam: ex,
      meta: extractUnitFromExamTitle(ex.title),
      qCount: countForExam(ex),
    }))
    .filter((entry) => entry.qCount > 0);

  const examsWithUnitTitles = titledUnitEntries.filter((e) => e.meta !== null);
  const distinctTitleUnitKeys = new Set(
    examsWithUnitTitles.map((e) => e.meta!.unitKey)
  );

  // Nếu có >= 2 bài thi riêng mang nhãn Unit (vd: REVIEW UNIT 1..8 của CNTT) -> ưu tiên chuyển trực tiếp giữa các bài Unit
  if (distinctTitleUnitKeys.size >= 2) {
    const bucketMap = new Map<
      string,
      {
        unitKey: string;
        label: string;
        sortOrder: number;
        questionCount: number;
        exams: StudentSkillNavExamSummary[];
        isExplicitUnit: boolean;
        skills: Set<QuestionKind>;
      }
    >();

    for (const entry of examsWithUnitTitles) {
      const m = entry.meta!;
      let b = bucketMap.get(m.unitKey);
      if (!b) {
        b = {
          unitKey: m.unitKey,
          label: m.label,
          sortOrder: m.unitNumber,
          questionCount: 0,
          exams: [],
          isExplicitUnit: m.isExplicitUnit,
          skills: new Set<QuestionKind>(),
        };
        bucketMap.set(m.unitKey, b);
      }
      b.questionCount += entry.qCount;
      b.exams.push(entry.exam);
      for (const [k, v] of Object.entries(entry.exam.questionCountsByType)) {
        if ((v ?? 0) > 0) b.skills.add(k as QuestionKind);
      }
    }

    return Array.from(bucketMap.values())
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((b) => {
        const sortedExams = [...b.exams].sort((a, x) =>
          compareExamsForSkill(a, x, options?.preferredExamId)
        );
        return {
          unitKey: b.unitKey,
          label: b.label,
          sortOrder: b.sortOrder,
          questionCount: b.questionCount,
          exams: sortedExams,
          primaryExam: sortedExams[0],
          hasActiveAttempt: sortedExams.some((e) => Boolean(e.activeAttemptId)),
          isInternalToExam: false,
          isExplicitUnit: b.isExplicitUnit,
          availableSkills: SKILL_NAV_ORDER.filter((s) => b.skills.has(s)),
        };
      });
  }

  // Nếu bản thân bài hiện tại có >= 2 Unit gắn nhãn tường minh ở nội bộ câu hỏi
  if (currentInternalUnits.length >= 2 && fallbackCurrentExam) {
    return currentInternalUnits
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((u) => {
        const skills = SKILL_NAV_ORDER.filter(
          (s) => (u.questionCountsByType[s] ?? 0) > 0
        );
        return {
          unitKey: u.unitKey,
          label: u.label,
          sortOrder: u.sortOrder,
          questionCount: u.scopedCount,
          exams: [fallbackCurrentExam],
          primaryExam: fallbackCurrentExam,
          hasActiveAttempt: Boolean(fallbackCurrentExam.activeAttemptId),
          isInternalToExam: true,
          isExplicitUnit: u.isExplicitUnit,
          availableSkills: skills,
        };
      });
  }

  // Trên trang lớp: nếu không tách đề theo Unit nhưng các đề có gắn nhãn Unit tường minh (>= 2 Unit)
  if (!options?.currentExamId && relevantExams.length > 0) {
    const aggMap = new Map<
      string,
      {
        unitKey: string;
        label: string;
        sortOrder: number;
        questionCount: number;
        exams: StudentSkillNavExamSummary[];
        isExplicitUnit: boolean;
        skills: Set<QuestionKind>;
      }
    >();

    for (const ex of relevantExams) {
      for (const u of ex.unitSummaries ?? []) {
        const cnt = activeSkill
          ? u.questionCountsByType[activeSkill] ?? 0
          : u.questionCount;
        if (cnt <= 0) continue;
        let agg = aggMap.get(u.unitKey);
        if (!agg) {
          agg = {
            unitKey: u.unitKey,
            label: u.label,
            sortOrder: u.sortOrder,
            questionCount: 0,
            exams: [],
            isExplicitUnit: u.isExplicitUnit,
            skills: new Set<QuestionKind>(),
          };
          aggMap.set(u.unitKey, agg);
        }
        agg.questionCount += cnt;
        if (!agg.exams.some((x) => x.id === ex.id)) {
          agg.exams.push(ex);
        }
        for (const [k, v] of Object.entries(u.questionCountsByType)) {
          if ((v ?? 0) > 0) agg.skills.add(k as QuestionKind);
        }
      }
    }

    if (aggMap.size >= 2) {
      return Array.from(aggMap.values())
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((agg) => {
          const sortedExams = [...agg.exams].sort((a, x) =>
            compareExamsForSkill(a, x, options?.preferredExamId)
          );
          return {
            unitKey: agg.unitKey,
            label: agg.label,
            sortOrder: agg.sortOrder,
            questionCount: agg.questionCount,
            exams: sortedExams,
            primaryExam: sortedExams[0],
            hasActiveAttempt: sortedExams.some((e) =>
              Boolean(e.activeAttemptId)
            ),
            isInternalToExam: true,
            isExplicitUnit: agg.isExplicitUnit,
            availableSkills: SKILL_NAV_ORDER.filter((s) => agg.skills.has(s)),
          };
        });
    }
  }

  return [];
}
