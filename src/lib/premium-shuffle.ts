import { SECTION_ORDER } from "@/lib/exam-sections";
import { shuffleArray } from "@/lib/grading";

export type PremiumShuffleMode =
  | "shuffle_questions"
  | "shuffle_choices"
  | "shuffle_both"
  | "restore";

export interface ShuffleableQuestionMeta {
  id: string;
  questionType: string;
  essaySubtype?: string | null;
  readingPassage?: string | null;
  choices: Array<{ id: string }>;
}

/**
 * Kiểm tra quyền tráo câu hỏi / đáp án thủ công cho sinh viên Premium.
 * - Sinh viên thường: luôn false (không thấy nút, không gọi được API).
 * - Bài ôn tập (PRACTICE_IMMEDIATE): Premium được tráo mặc định.
 * - Bài kiểm tra chính thức (EXAM_AFTER_SUBMIT / EXAM_AFTER_CLOSE):
 *   chỉ cho phép khi giảng viên/Admin bật `allowPremiumShuffle`.
 */
export function canPremiumShuffleExam(params: {
  isPremium: boolean;
  revealMode: string;
  allowPremiumShuffle?: boolean | null;
}): boolean {
  if (!params.isPremium) return false;
  if (params.revealMode === "PRACTICE_IMMEDIATE") return true;
  return Boolean(params.allowPremiumShuffle);
}

/**
 * Trộn mảng đảm bảo đổi khác thứ tự cũ khi có >= 2 phần tử.
 */
export function shuffleDifferentOrder<T>(
  items: T[],
  randomShuffle: <U>(arr: U[]) => U[] = shuffleArray
): T[] {
  if (items.length < 2) return [...items];
  for (let attempt = 0; attempt < 6; attempt++) {
    const next = randomShuffle(items);
    if (next.some((item, idx) => item !== items[idx])) {
      return next;
    }
  }
  // Đảm bảo chắc chắn khác thứ tự cũ nếu random trùng 6 lần liên tiếp
  return [...items.slice(1), items[0]];
}

/**
 * Tạo thứ tự câu hỏi giữ nguyên cấu trúc 5 phần, 3 dạng Tự luận và nhóm cùng đoạn văn Bài đọc.
 */
export function buildOrderedQuestionIds(params: {
  questions: ShuffleableQuestionMeta[];
  shuffleQuestions: boolean;
  ensureChangedFrom?: string[];
}): string[] {
  const orderedQuestionIds: string[] = [];
  const shouldShuffle = params.shuffleQuestions;

  for (const secType of SECTION_ORDER) {
    const inSec = params.questions.filter((q) => q.questionType === secType);
    if (inSec.length === 0) continue;

    if (secType === "ESSAY") {
      const subOrder = ["EN_TO_VI", "VI_TO_EN", "SENTENCE_REWRITE"] as const;
      for (const sub of subOrder) {
        const subQs = inSec.filter(
          (q) => (q.essaySubtype || "EN_TO_VI") === sub
        );
        const ids = subQs.map((q) => q.id);
        orderedQuestionIds.push(
          ...(shouldShuffle ? shuffleArray(ids) : ids)
        );
      }
    } else if (secType === "READING" && shouldShuffle) {
      const groups: string[][] = [];
      const groupByKey = new Map<string, string[]>();
      let freeBucketIdx = 0;
      for (const rq of inSec) {
        const passageKey = rq.readingPassage?.trim()
          ? `p:${rq.readingPassage.trim()}`
          : `free:${freeBucketIdx++}`;
        let bucket = groupByKey.get(passageKey);
        if (!bucket) {
          bucket = [];
          groupByKey.set(passageKey, bucket);
          groups.push(bucket);
        }
        bucket.push(rq.id);
      }
      const shuffledGroups = shuffleArray(groups);
      for (const g of shuffledGroups) {
        orderedQuestionIds.push(...(g.length > 1 ? shuffleArray(g) : g));
      }
    } else {
      const ids = inSec.map((q) => q.id);
      orderedQuestionIds.push(...(shouldShuffle ? shuffleArray(ids) : ids));
    }
  }

  // Đảm bảo chắc chắn đổi vị trí ít nhất 1 cặp nếu có từ 2 câu trở lên trong cùng nhóm có thể tráo
  if (
    shouldShuffle &&
    params.ensureChangedFrom &&
    params.ensureChangedFrom.length === orderedQuestionIds.length &&
    orderedQuestionIds.every((id, idx) => id === params.ensureChangedFrom![idx])
  ) {
    const retry = buildDifferentSegmentOrder(params.questions);
    if (retry.some((id, idx) => id !== params.ensureChangedFrom![idx])) {
      return retry;
    }
  }

  return orderedQuestionIds;
}

function buildDifferentSegmentOrder(
  questions: ShuffleableQuestionMeta[]
): string[] {
  const result: string[] = [];
  for (const secType of SECTION_ORDER) {
    const inSec = questions.filter((q) => q.questionType === secType);
    if (inSec.length === 0) continue;

    if (secType === "ESSAY") {
      const subOrder = ["EN_TO_VI", "VI_TO_EN", "SENTENCE_REWRITE"] as const;
      for (const sub of subOrder) {
        const subQs = inSec.filter(
          (q) => (q.essaySubtype || "EN_TO_VI") === sub
        );
        result.push(...shuffleDifferentOrder(subQs.map((q) => q.id)));
      }
    } else if (secType === "READING") {
      const groups: string[][] = [];
      const groupByKey = new Map<string, string[]>();
      let freeBucketIdx = 0;
      for (const rq of inSec) {
        const passageKey = rq.readingPassage?.trim()
          ? `p:${rq.readingPassage.trim()}`
          : `free:${freeBucketIdx++}`;
        let bucket = groupByKey.get(passageKey);
        if (!bucket) {
          bucket = [];
          groupByKey.set(passageKey, bucket);
          groups.push(bucket);
        }
        bucket.push(rq.id);
      }
      const nextGroups = shuffleDifferentOrder(groups);
      for (const g of nextGroups) {
        result.push(...(g.length > 1 ? shuffleDifferentOrder(g) : g));
      }
    } else {
      result.push(...shuffleDifferentOrder(inSec.map((q) => q.id)));
    }
  }
  return result;
}

/**
 * Tạo bản đồ tráo đáp án A/B/C/D cho các câu trắc nghiệm / bài đọc / nghe.
 * Giữ nguyên thứ tự match_<questionId> hiện có để tránh rối phần Matching đang làm dở.
 */
export function buildShuffledChoiceOrders(params: {
  questions: ShuffleableQuestionMeta[];
  existingChoiceOrders: Record<string, string[]>;
  ensureChanged?: boolean;
}): Record<string, string[]> {
  const next: Record<string, string[]> = { ...params.existingChoiceOrders };
  let anyChanged = false;

  for (const q of params.questions) {
    if (
      q.questionType !== "MULTIPLE_CHOICE" &&
      q.questionType !== "READING" &&
      q.questionType !== "LISTENING"
    ) {
      continue;
    }
    const validIds = q.choices.map((c) => c.id);
    if (validIds.length < 2) {
      next[q.id] = validIds;
      continue;
    }
    const prev = Array.isArray(params.existingChoiceOrders[q.id])
      ? params.existingChoiceOrders[q.id].filter((id) => validIds.includes(id))
      : validIds;
    const base = prev.length === validIds.length ? prev : validIds;
    const shuffled = params.ensureChanged
      ? shuffleDifferentOrder(base)
      : shuffleArray(base);
    if (shuffled.some((id, idx) => id !== base[idx])) {
      anyChanged = true;
    }
    next[q.id] = shuffled;
  }

  // Fallback nếu không câu nào đổi (rất hiếm khi ensureChanged = false)
  if (!anyChanged && params.ensureChanged) {
    for (const q of params.questions) {
      if (
        (q.questionType === "MULTIPLE_CHOICE" ||
          q.questionType === "READING" ||
          q.questionType === "LISTENING") &&
        q.choices.length >= 2
      ) {
        const ids = q.choices.map((c) => c.id);
        next[q.id] = [...ids.slice(1), ids[0]];
        break;
      }
    }
  }

  return next;
}

/**
 * Chuẩn hóa danh sách string[] an toàn từ trường Json của Prisma.
 */
export function parseStringArrayJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.length > 0);
}

/**
 * Chuẩn hóa Record<string, string[]> an toàn từ trường Json của Prisma.
 */
export function parseChoiceOrdersJson(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      out[k] = v.filter((item): item is string => typeof item === "string");
    }
  }
  return out;
}

/**
 * Kiểm tra xem người dùng có thể kích hoạt chế độ vòng ôn nhanh Premium hay không.
 */
export function isQuickReviewSize(val: unknown): val is 10 | 20 | 30 {
  return val === 10 || val === 20 || val === 30;
}

/**
 * Format nhãn câu hỏi A/B/C/D theo thứ tự hiện tại của choiceOrders.
 */
export const DISPLAY_CHOICE_LABELS = ["A", "B", "C", "D"] as const;

