import {
  AttemptStatus,
  EssayGradingStatus,
  ExamSectionType,
  RevealMode,
} from "@prisma/client";
import { MatchingPairItem } from "./parsers/types";
import { SECTION_LABELS, SECTION_ORDER } from "./exam-sections";

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds < 0) {
    return "00:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function calculateScore10(
  correctCount: number,
  totalQuestions: number
): number {
  if (totalQuestions <= 0) return 0;
  return Math.round((correctCount / totalQuestions) * 10 * 100) / 100;
}

export function roundScore2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Chuẩn hóa câu trả lời Tự luận trước khi so khớp tự động:
 * bỏ khoảng trắng thừa ở đầu/cuối & giữa các từ, không phân biệt hoa/thường.
 */
export function normalizeEssayText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u00a0\u202f\s]+/g, " ")
    .trim()
    .toLocaleLowerCase("vi-VN");
}

/**
 * Chuẩn hóa thông minh cho câu điền đáp án / tự luận ngắn:
 * - Không phân biệt hoa/thường, bỏ khoảng trắng thừa, chuẩn hóa ngoặc/gạch nối Unicode.
 * - Chuẩn hóa dấu chấm/phẩy giữa chữ số (`$1,5 MILLION` == `$1.5 million`, `1,000` == `1.000`).
 * - Chuẩn hóa dấu chấm phẩy/phẩy (`;` / `,`), khoảng trắng cạnh dấu câu và dấu câu kết thúc thừa ở cuối (`.,;`).
 * - Vẫn bảo toàn giá trị khác biệt (`1.5` != `15`, `1.5` != `1.6`, `cat` != `cats`).
 */
export function normalizeFillBlankForMatch(
  raw: string | null | undefined
): string {
  const base = normalizeEssayText(raw);
  if (!base) return "";

  return base
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/，/g, ",")
    .replace(/．/g, ".")
    .replace(/([$€£¥₫])\s+(?=\d)/g, "$1")
    .replace(/(\d)\s+%/g, "$1%")
    .replace(/(\d)\s*[,.]\s*(?=\d)/g, "$1.")
    .replace(/\s+([.,;?!:])/g, "$1")
    .replace(/\s*[,;]+\s*/g, ", ")
    .replace(/^[“"]([^“”"]+)[”"]$/g, "$1")
    .replace(/[.,;?!:\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Chuẩn hóa biểu thức số và tiền tệ tương đương (1,5 == 1.5, 1,50 == 1.5,
 * 75.000 == 75,000 == 75000, $75,000 == 75.000$, 1.500,5 == 1,500.50)
 * mà vẫn giữ khác biệt giá trị thật (1.5 != 15, 75.000 != 750.000).
 */
function normalizeSingleNumericToken(token: string): string {
  // Bỏ qua ngày tháng hoặc chuỗi có nhiều dấu phân cách kiểu không phải số thuần
  if (token.includes("/")) return token;

  // Dạng phân cách hàng nghìn thuần: 75.000, 75,000, 1,250,000, 1 000 000
  if (/^\d{1,3}(?:[.,\s]\d{3})+$/.test(token)) {
    return token.replace(/[.,\s]/g, "");
  }

  // Dạng hỗn hợp vừa có phân cách hàng nghìn vừa có phần thập phân: 1,500.50 hoặc 1.500,50
  const mixedMatch = token.match(
    /^(\d{1,3}(?:[.,\s]\d{3})+)([.,])(\d{1,2})$/
  );
  if (mixedMatch) {
    const intPart = mixedMatch[1].replace(/[.,\s]/g, "");
    const decPart = mixedMatch[3].replace(/0+$/, "");
    return decPart ? `${intPart}.${decPart}` : intPart;
  }

  // Dạng thập phân đơn: 1,5 | 1.5 | 1,50 | 0.750
  const decMatch = token.match(/^(\d+)[,.](\d+)$/);
  if (decMatch) {
    const intPart = decMatch[1];
    const decPart = decMatch[2].replace(/0+$/, "");
    return decPart ? `${intPart}.${decPart}` : intPart;
  }

  return token;
}

export function normalizeNumericTokensForMatch(
  raw: string | null | undefined
): string {
  const base = normalizeEssayText(raw);
  if (!base) return "";

  const normalized = base
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/，/g, ",")
    .replace(/．/g, ".")
    // Đưa ký hiệu tiền tệ về chuẩn trước số (75.000$ -> $75.000, 75000 đ -> ₫75000)
    .replace(/(\d[\d.,\s]*\d|\d)\s*([$€£¥₫])/g, "$2$1")
    .replace(/([$€£¥₫])\s+(?=\d)/g, "$1")
    .replace(/\b(\d[\d.,\s]*\d|\d)\s*(?:vnđ|vnd|đồng|dong|đ)\b/gi, "₫$1")
    .replace(/(\d)\s+%/g, "$1%")
    // Chuẩn hóa từng cụm số (bao gồm cả số có khoảng trắng hàng nghìn như "75 000")
    .replace(/\d+(?:[.,]\d+|\s\d{3})+/g, (match) =>
      normalizeSingleNumericToken(match)
    )
    .replace(/\s+([.,;?!:])/g, "$1")
    .replace(/\s*[,;]+\s*/g, ", ")
    .replace(/^[“"]([^“”"]+)[”"]$/g, "$1")
    .replace(/[.,;?!:\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return normalized;
}

export function isEssayAutoMatch(
  studentAnswer: string | null | undefined,
  sampleAnswer: string | null | undefined,
  acceptableAnswers: unknown
): boolean {
  const normStudent = normalizeFillBlankForMatch(studentAnswer);
  const normStudentNumeric = normalizeNumericTokensForMatch(studentAnswer);
  if (!normStudent && !normStudentNumeric) return false;

  const candidates: string[] = [];
  if (sampleAnswer) candidates.push(sampleAnswer);
  if (Array.isArray(acceptableAnswers)) {
    for (const item of acceptableAnswers) {
      if (typeof item === "string" && item.trim()) {
        candidates.push(item);
      }
    }
  }

  return candidates.some((c) => {
    if (normStudent && normalizeFillBlankForMatch(c) === normStudent) {
      return true;
    }
    if (
      normStudentNumeric &&
      normalizeNumericTokensForMatch(c) === normStudentNumeric
    ) {
      return true;
    }
    return false;
  });
}

export function getEffectiveEssayAnswerRatio(params: {
  manualScoreRatio: number | null | undefined;
  autoScoreRatio: number | null | undefined;
  textAnswer?: string | null;
  essaySampleAnswer?: string | null;
  essayAcceptableAnswers?: unknown;
}): { ratio: number; isCorrect: boolean; liveMatched: boolean } {
  const hasEssayKey =
    params.essaySampleAnswer !== undefined ||
    params.essayAcceptableAnswers !== undefined;
  const liveMatched = hasEssayKey
    ? isEssayAutoMatch(
        params.textAnswer,
        params.essaySampleAnswer,
        params.essayAcceptableAnswers
      )
    : false;
  const rawRatio =
    params.manualScoreRatio !== null && params.manualScoreRatio !== undefined
      ? params.manualScoreRatio
      : liveMatched
      ? 1
      : params.autoScoreRatio ?? 0;
  const ratio = Math.max(0, Math.min(1, rawRatio));
  return {
    ratio,
    isCorrect: ratio >= 0.999,
    liveMatched,
  };
}

export function computeMatchingRatio(
  studentMatchingRaw: unknown,
  correctPairsRaw: unknown
): { ratio: number; matchedPairs: number; totalPairs: number } {
  const pairs = Array.isArray(correctPairsRaw)
    ? (correctPairsRaw as MatchingPairItem[])
    : [];
  if (pairs.length === 0) {
    return { ratio: 0, matchedPairs: 0, totalPairs: 0 };
  }

  const studentMap =
    studentMatchingRaw && typeof studentMatchingRaw === "object"
      ? (studentMatchingRaw as Record<string, string>)
      : {};

  let matched = 0;
  for (const p of pairs) {
    const picked = normalizeEssayText(studentMap[p.id]);
    const expected = normalizeEssayText(p.right);
    if (picked && expected && picked === expected) {
      matched++;
    }
  }

  return {
    ratio: matched / pairs.length,
    matchedPairs: matched,
    totalPairs: pairs.length,
  };
}

export interface SectionScoreBreakdownItem {
  type: ExamSectionType;
  title: string;
  maxPoints: number;
  earnedPoints: number;
  correctCount: number;
  totalQuestions: number;
}

export function computeAttemptBreakdown(params: {
  sections: Array<{
    id?: string;
    type: ExamSectionType;
    title: string;
    orderIndex: number;
    points: number;
  }>;
  questions: Array<{
    id: string;
    sectionId?: string | null;
    questionType: ExamSectionType;
    matchingPairs?: unknown;
    essaySampleAnswer?: string | null;
    essayAcceptableAnswers?: unknown;
  }>;
  answers: Array<{
    questionId: string;
    textAnswer?: string | null;
    isCorrect: boolean | null;
    autoScoreRatio: number | null;
    manualScoreRatio: number | null;
    essayStatus: EssayGradingStatus | null;
    matchingAnswers: unknown;
  }>;
}): {
  sectionBreakdown: SectionScoreBreakdownItem[];
  totalScore: number;
  correctCount: number;
  totalQuestions: number;
  hasEssay: boolean;
  essayGradingStatus: EssayGradingStatus | null;
} {
  const answerByQ = new Map(params.answers.map((a) => [a.questionId, a]));

  const presentTypes = SECTION_ORDER.filter((t) =>
    params.questions.some((q) => q.questionType === t)
  );

  const effectiveSections =
    params.sections.length > 0
      ? [...params.sections].sort((a, b) => a.orderIndex - b.orderIndex)
      : presentTypes.map((type, idx) => ({
          id: undefined,
          type,
          title: SECTION_LABELS[type],
          orderIndex: idx + 1,
          points: presentTypes.length === 1 ? 10 : 10 / presentTypes.length,
        }));

  let totalScore = 0;
  let totalCorrectCount = 0;
  let hasEssay = false;
  let allEssayFinalized = true;
  let anyEssayNeedsReview = false;

  const sectionBreakdown: SectionScoreBreakdownItem[] = [];

  for (const sec of effectiveSections) {
    const secQuestions = params.questions.filter((q) =>
      sec.id ? q.sectionId === sec.id || q.questionType === sec.type : q.questionType === sec.type
    );
    if (secQuestions.length === 0) continue;

    let ratioSum = 0;
    let secCorrect = 0;

    for (const q of secQuestions) {
      const ans = answerByQ.get(q.id);
      if (q.questionType === "ESSAY") {
        hasEssay = true;
        if (ans?.essayStatus !== "TEACHER_FINALIZED") {
          allEssayFinalized = false;
        }
        if (!ans || ans.essayStatus === "NEEDS_TEACHER_REVIEW" || !ans.essayStatus) {
          anyEssayNeedsReview = true;
        }
        const { ratio: clamped, isCorrect: essayCorrect } =
          getEffectiveEssayAnswerRatio({
            manualScoreRatio: ans?.manualScoreRatio,
            autoScoreRatio: ans?.autoScoreRatio,
            textAnswer: ans?.textAnswer,
            essaySampleAnswer: q.essaySampleAnswer,
            essayAcceptableAnswers: q.essayAcceptableAnswers,
          });
        ratioSum += clamped;
        if (essayCorrect) {
          secCorrect++;
        }
      } else if (q.questionType === "MATCHING") {
        const matchRes = computeMatchingRatio(
          ans?.matchingAnswers,
          q.matchingPairs
        );
        ratioSum += matchRes.ratio;
        if (matchRes.totalPairs > 0 && matchRes.matchedPairs === matchRes.totalPairs) {
          secCorrect++;
        }
      } else {
        if (ans?.isCorrect) {
          ratioSum += 1;
          secCorrect++;
        }
      }
    }

    const earnedPoints = roundScore2(
      (ratioSum / secQuestions.length) * sec.points
    );
    totalScore = roundScore2(totalScore + earnedPoints);
    totalCorrectCount += secCorrect;

    sectionBreakdown.push({
      type: sec.type,
      title: sec.title,
      maxPoints: roundScore2(sec.points),
      earnedPoints,
      correctCount: secCorrect,
      totalQuestions: secQuestions.length,
    });
  }

  const essayGradingStatus: EssayGradingStatus | null = !hasEssay
    ? null
    : allEssayFinalized
    ? "TEACHER_FINALIZED"
    : anyEssayNeedsReview
    ? "NEEDS_TEACHER_REVIEW"
    : "AUTO_GRADED";

  return {
    sectionBreakdown,
    totalScore: Math.min(10, Math.max(0, roundScore2(totalScore))),
    correctCount: totalCorrectCount,
    totalQuestions: params.questions.length,
    hasEssay,
    essayGradingStatus,
  };
}

export function canRevealFullResult(params: {
  revealMode: RevealMode;
  attemptStatus: AttemptStatus;
  examCloseAt: Date | null;
  essayGradingStatus?: EssayGradingStatus | null;
  now?: Date;
}): boolean {
  if (params.attemptStatus === "IN_PROGRESS") {
    return false;
  }
  if (
    params.essayGradingStatus &&
    params.essayGradingStatus !== "TEACHER_FINALIZED"
  ) {
    return false;
  }
  if (params.revealMode === "EXAM_AFTER_CLOSE" && params.examCloseAt) {
    const now = params.now ?? new Date();
    return now >= params.examCloseAt;
  }
  return true;
}

/**
 * Chuẩn hóa thời gian làm từng câu sao cho tổng thời gian tất cả các câu
 * khớp chính xác với tổng thời gian làm bài (durationSeconds) mà vẫn giữ đúng
 * tỷ lệ thời gian thực tế sinh viên đã dành cho từng câu.
 */
export function reconcileQuestionTimings(
  questionIds: string[],
  rawMap: Record<string, number>,
  totalDurationSeconds: number
): Record<string, number> {
  const result: Record<string, number> = {};
  const count = questionIds.length;
  if (count === 0) return result;

  const targetTotal = Math.max(0, Math.round(totalDurationSeconds));
  const raws = questionIds.map((id) => {
    const val = rawMap[id];
    return typeof val === "number" && Number.isFinite(val) && val > 0 ? val : 0;
  });
  const rawSum = raws.reduce((sum, v) => sum + v, 0);

  if (rawSum <= 0) {
    const base = Math.floor(targetTotal / count);
    let remainder = targetTotal - base * count;
    for (let i = 0; i < count; i++) {
      const bonus = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder--;
      result[questionIds[i]] = base + bonus;
    }
    return result;
  }

  const exactShares = raws.map((v) => (v / rawSum) * targetTotal);
  const floored = exactShares.map((s) => Math.floor(s));
  let remainder = targetTotal - floored.reduce((sum, v) => sum + v, 0);

  const indicesByFraction = questionIds
    .map((_, idx) => ({
      idx,
      frac: exactShares[idx] - floored[idx],
      raw: raws[idx],
    }))
    .sort((a, b) => {
      if (b.frac !== a.frac) return b.frac - a.frac;
      return b.raw - a.raw;
    });

  for (let k = 0; k < indicesByFraction.length && remainder > 0; k++) {
    floored[indicesByFraction[k].idx] += 1;
    remainder--;
  }

  for (let i = 0; i < count; i++) {
    result[questionIds[i]] = floored[i];
  }
  return result;
}

/**
 * Tính tổng thời gian hiệu lực (giây) cho một lượt làm bài.
 * Nếu bài vẫn đang làm dở (`IN_PROGRESS`, `durationSeconds` đang là `null`),
 * tính số giây đã trôi qua từ `startedAt` đến hiện tại (giới hạn bởi `expiresAt`).
 */
/**
 * Giới hạn cứng tối đa một phiên làm bài IN_PROGRESS được phép mở (120 phút).
 * Quá 120 phút kể từ lúc bắt đầu sẽ tự động hết hạn và chốt bài.
 */
export const MAX_ACTIVE_ATTEMPT_MINUTES = 120;
export const MAX_ACTIVE_ATTEMPT_MS = MAX_ACTIVE_ATTEMPT_MINUTES * 60 * 1000;

export function getHardAttemptExpiry(
  startedAt: Date | string,
  expiresAt?: Date | string | null
): Date {
  const startMs = new Date(startedAt).getTime();
  const expMs = expiresAt ? new Date(expiresAt).getTime() : NaN;
  if (!Number.isFinite(startMs)) {
    return Number.isFinite(expMs) ? new Date(expMs) : new Date();
  }
  const hardCapMs = startMs + MAX_ACTIVE_ATTEMPT_MS;
  if (Number.isFinite(expMs) && expMs < hardCapMs) {
    return new Date(expMs);
  }
  return new Date(hardCapMs);
}

export function isAttemptHardExpired(
  attempt: {
    status: string;
    startedAt: Date | string;
    expiresAt?: Date | string | null;
  },
  now: Date = new Date(),
  graceMs = 0
): boolean {
  if (attempt.status !== "IN_PROGRESS") return false;
  const hardExpiry = getHardAttemptExpiry(attempt.startedAt, attempt.expiresAt);
  return now.getTime() >= hardExpiry.getTime() + graceMs;
}

export function computeEffectiveAttemptDurationSeconds(params: {
  status: string;
  durationSeconds: number | null | undefined;
  startedAt: Date | string;
  submittedAt?: Date | string | null;
  expiresAt?: Date | string | null;
  now?: Date;
}): number | null {
  if (
    typeof params.durationSeconds === "number" &&
    Number.isFinite(params.durationSeconds) &&
    params.durationSeconds > 0
  ) {
    return Math.round(params.durationSeconds);
  }

  const startMs = new Date(params.startedAt).getTime();
  if (!Number.isFinite(startMs)) {
    return typeof params.durationSeconds === "number"
      ? params.durationSeconds
      : null;
  }

  if (params.status === "IN_PROGRESS") {
    const nowMs = (params.now ?? new Date()).getTime();
    const hardExpMs = getHardAttemptExpiry(
      params.startedAt,
      params.expiresAt
    ).getTime();
    const endMs = Math.min(nowMs, hardExpMs);
    return Math.max(0, Math.round((endMs - startMs) / 1000));
  }

  if (params.submittedAt) {
    const subMs = new Date(params.submittedAt).getTime();
    if (Number.isFinite(subMs) && subMs > startMs) {
      return Math.max(0, Math.round((subMs - startMs) / 1000));
    }
  }

  return typeof params.durationSeconds === "number"
    ? Math.max(0, Math.round(params.durationSeconds))
    : null;
}

/**
 * Trả về map thời gian làm từng câu (giây). Với các lượt làm bài cũ trước
 * khi bật đồng hồ từng câu (mọi câu đều 0s nhưng tổng thời gian > 0s), phân bổ
 * đều từ tổng thời gian thật để bảng & trung bình theo câu phản ánh chính xác.
 */
export function resolveAttemptQuestionTimings(
  durationSeconds: number | null | undefined,
  questionIds: string[],
  rawMap: Record<string, number>
): { timings: Record<string, number>; estimated: boolean } {
  const positiveVals = questionIds
    .map((id) => rawMap[id])
    .filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
    )
    .map((v) => Math.round(v));

  if (positiveVals.length > 0) {
    // Phát hiện dữ liệu cũ từng bị chia đều từ tổng thời gian (mọi câu đều >0 và chênh ≤ 1s)
    const count = questionIds.length;
    const minV = Math.min(...positiveVals);
    const maxV = Math.max(...positiveVals);
    const sumV = positiveVals.reduce((s, v) => s + v, 0);
    const targetDur =
      typeof durationSeconds === "number" && Number.isFinite(durationSeconds)
        ? Math.round(durationSeconds)
        : 0;
    const looksLikeUniformSplit =
      count >= 4 &&
      positiveVals.length === count &&
      maxV - minV <= 1 &&
      targetDur > 0 &&
      Math.abs(sumV - targetDur) <= 1;

    const cleaned: Record<string, number> = {};
    for (const id of questionIds) {
      const v = rawMap[id];
      cleaned[id] =
        typeof v === "number" && Number.isFinite(v) && v >= 0
          ? Math.round(v)
          : 0;
    }
    return { timings: cleaned, estimated: looksLikeUniformSplit };
  }

  if (
    typeof durationSeconds === "number" &&
    Number.isFinite(durationSeconds) &&
    durationSeconds > 0 &&
    questionIds.length > 0
  ) {
    return {
      timings: reconcileQuestionTimings(questionIds, {}, durationSeconds),
      estimated: true,
    };
  }

  return { timings: {}, estimated: false };
}

export interface QuestionAverageTimingResult {
  avgByQuestionId: Record<string, number | null>;
  estimated: boolean;
  realTimedAttemptCount: number;
  poolAttemptCount: number;
  avgTotalDurationSeconds: number | null;
}

/**
 * Nguồn tính thống nhất duy nhất cho thời gian trung bình mỗi câu.
 * Dùng chung giữa Bảng quản lý thời gian theo câu, Tỉ lệ làm đúng theo câu,
 * API kết quả và xuất Excel để tránh lệch số liệu.
 */
export function computeQuestionAverageTimings(params: {
  questionIds: string[];
  attempts: Array<{
    durationSeconds?: number | null;
    questionTimings: Record<string, number>;
    timingsEstimated: boolean;
  }>;
}): QuestionAverageTimingResult {
  const { questionIds, attempts } = params;
  const realTimedAttempts = attempts.filter(
    (a) =>
      !a.timingsEstimated &&
      Object.values(a.questionTimings || {}).some(
        (v) => typeof v === "number" && Number.isFinite(v) && v > 0
      )
  );
  const pool = realTimedAttempts.length > 0 ? realTimedAttempts : attempts;
  const estimated =
    realTimedAttempts.length === 0 && attempts.some((a) => a.timingsEstimated);

  const avgByQuestionId: Record<string, number | null> = {};
  for (const qId of questionIds) {
    let sum = 0;
    let count = 0;
    for (const att of pool) {
      const val = att.questionTimings?.[qId];
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        sum += val;
        count++;
      }
    }
    avgByQuestionId[qId] = count > 0 ? Math.round(sum / count) : null;
  }

  const validTotals = pool
    .map((a) => a.durationSeconds)
    .filter((d): d is number => typeof d === "number" && Number.isFinite(d) && d >= 0);
  const avgTotalDurationSeconds =
    validTotals.length > 0
      ? Math.round(
          validTotals.reduce((acc, d) => acc + d, 0) / validTotals.length
        )
      : null;

  return {
    avgByQuestionId,
    estimated,
    realTimedAttemptCount: realTimedAttempts.length,
    poolAttemptCount: pool.length,
    avgTotalDurationSeconds,
  };
}
