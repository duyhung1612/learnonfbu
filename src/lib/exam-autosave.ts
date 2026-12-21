import type { QuestionKind } from "@/lib/parsers/types";

export const ANSWER_BATCH_DEBOUNCE_MS = 5_000;
export const ANSWER_BATCH_MAX_WAIT_MS = 25_000;
export const ANSWER_BATCH_MAX_ITEMS = 15;
export const MAX_KEEPALIVE_BODY_BYTES = 55_000;
export const RETRY_BASE_DELAY_MS = 2_000;
export const RETRY_MAX_DELAY_MS = 30_000;
export const RETRY_AFTER_MAX_MS = 60_000;
export const KEEPALIVE_DEDUPE_WINDOW_MS = 600;

export type ExamSaveStatus = "idle" | "saving" | "saved" | "unsaved";

export interface AutosaveFeedback {
  isCorrect: boolean;
  correctChoiceId: string | null;
  correctDisplayLabel: string;
  explanation: string;
}

export interface AnswerSnapshot {
  choiceId?: string | null;
  textAnswer?: string;
  matchingAnswers?: Record<string, string>;
  locked?: boolean;
  updatedAtMs?: number;
}

export interface QueuedAnswerPatch {
  questionId: string;
  questionType: QuestionKind;
  revision: number;
  clientUpdatedAt: number;
  choiceId?: string;
  textAnswer?: string;
  matchingAnswers?: Record<string, string>;
  lockPractice?: boolean;
  isDraft?: boolean;
  timeSpentSeconds: number;
}

export type CrossTabAttemptMessage =
  | {
      type: "ANSWER_SAVED";
      attemptId: string;
      tabId: string;
      questionId: string;
      questionType: QuestionKind;
      choiceId?: string | null;
      textAnswer?: string;
      matchingAnswers?: Record<string, string>;
      feedback?: AutosaveFeedback | null;
      savedAtMs: number;
    }
  | {
      type: "ATTEMPT_FINISHED";
      attemptId: string;
      tabId: string;
      reason: "submitted" | "expired";
      atMs: number;
    };

export function createCrossTabChannelName(attemptId: string): string {
  return `fbu_attempt_sync_${attemptId}`;
}

export function createCrossTabStorageKey(attemptId: string): string {
  return `fbu_attempt_signal_${attemptId}`;
}

export function canonicalizeMatchingMap(
  map?: Record<string, string> | null
): Record<string, string> {
  if (!map || typeof map !== "object") return {};
  const entries = Object.entries(map)
    .map(([k, v]) => [k, typeof v === "string" ? v.trim() : ""] as const)
    .filter(([, v]) => v.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    out[k] = v;
  }
  return out;
}

export function areMatchingMapsEqual(
  a?: Record<string, string> | null,
  b?: Record<string, string> | null
): boolean {
  const ca = canonicalizeMatchingMap(a);
  const cb = canonicalizeMatchingMap(b);
  const ka = Object.keys(ca);
  const kb = Object.keys(cb);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i] || ca[ka[i]] !== cb[kb[i]]) {
      return false;
    }
  }
  return true;
}

export function serializeAnswerSnapshot(
  kind: QuestionKind,
  snapshot?: AnswerSnapshot | null
): string {
  if (!snapshot) return "";
  if (kind === "ESSAY") {
    return JSON.stringify({
      t: "E",
      v: snapshot.textAnswer ?? "",
      l: Boolean(snapshot.locked),
    });
  }
  if (kind === "MATCHING") {
    return JSON.stringify({
      t: "M",
      v: canonicalizeMatchingMap(snapshot.matchingAnswers),
      l: Boolean(snapshot.locked),
    });
  }
  return JSON.stringify({
    t: "C",
    v: snapshot.choiceId ?? null,
    l: Boolean(snapshot.locked),
  });
}

export function hasAnswerChanged(
  kind: QuestionKind,
  next: AnswerSnapshot,
  baseline?: AnswerSnapshot | null
): boolean {
  if (!baseline) {
    // Coi như chưa thay đổi nếu đáp án mới vẫn hoàn toàn trống
    if (kind === "ESSAY") {
      return Boolean(next.textAnswer && next.textAnswer.length > 0) || Boolean(next.locked);
    }
    if (kind === "MATCHING") {
      return (
        Object.keys(canonicalizeMatchingMap(next.matchingAnswers)).length > 0 ||
        Boolean(next.locked)
      );
    }
    return Boolean(next.choiceId) || Boolean(next.locked);
  }
  return serializeAnswerSnapshot(kind, next) !== serializeAnswerSnapshot(kind, baseline);
}

export function parseRetryAfterMs(
  headerVal: string | null | undefined,
  nowMs = Date.now()
): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (!trimmed) return null;

  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(RETRY_AFTER_MAX_MS, Math.max(1_000, Math.round(asSeconds * 1000)));
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - nowMs;
    if (delta > 0) {
      return Math.min(RETRY_AFTER_MAX_MS, Math.max(1_000, Math.round(delta)));
    }
  }

  return null;
}

/**
 * Exponential backoff có random jitter ±20% (hoặc tôn trọng header Retry-After nếu server trả về).
 */
export function computeRetryDelayMs(params: {
  attempt: number;
  retryAfterHeader?: string | null;
  random?: number;
  nowMs?: number;
}): number {
  const fromHeader = parseRetryAfterMs(params.retryAfterHeader, params.nowMs);
  const rand =
    typeof params.random === "number" && Number.isFinite(params.random)
      ? Math.min(1, Math.max(0, params.random))
      : Math.random();
  const jitter = 0.85 + rand * 0.3;

  if (fromHeader !== null) {
    return Math.min(RETRY_AFTER_MAX_MS, Math.max(1_000, Math.round(fromHeader * (0.95 + rand * 0.2))));
  }

  const safeAttempt = Math.max(0, Math.min(8, Math.floor(params.attempt)));
  const expBase = Math.min(
    RETRY_MAX_DELAY_MS,
    RETRY_BASE_DELAY_MS * Math.pow(2, safeAttempt)
  );
  return Math.min(RETRY_AFTER_MAX_MS, Math.max(1_000, Math.round(expBase * jitter)));
}

export function isRetryableSaveStatus(status: number): boolean {
  return status === 429 || status === 408 || status >= 500;
}

/**
 * Chỉ coi là firewall challenge khi phản hồi KHÔNG phải JSON.
 * Phản hồi 429 JSON là rate-limit ứng dụng cần backoff + thử lại, không phải trang chặn firewall.
 */
export function isFirewallChallengeResponse(res: Response): boolean {
  const ct = res.headers.get("content-type")?.toLowerCase() || "";
  if (ct.includes("application/json")) return false;
  return (
    ct.includes("text/html") ||
    res.status === 403 ||
    res.status === 503 ||
    res.status === 429
  );
}

export function shouldAcceptRemoteAnswer(
  localUpdatedAtMs: number | undefined,
  remoteUpdatedAtMs: number
): boolean {
  if (!Number.isFinite(remoteUpdatedAtMs) || remoteUpdatedAtMs <= 0) {
    return false;
  }
  if (localUpdatedAtMs === undefined || !Number.isFinite(localUpdatedAtMs)) {
    return true;
  }
  return remoteUpdatedAtMs >= localUpdatedAtMs;
}

export interface BatchSchedulerTimerApi {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  now: () => number;
  random?: () => number;
}

export interface BatchFlushResult {
  ok: boolean;
  savedQuestionIds?: string[];
  lockedQuestionIds?: string[];
  conflictQuestionIds?: string[];
  retryable?: boolean;
  finished?: boolean;
  retryAfterHeader?: string | null;
}

/**
 * Bộ lập lịch gom đáp án dùng chung cho cả UI và kịch bản mô phỏng kiểm thử.
 * Đảm bảo: debounce 3.5s, mốc lưu tối đa 15s, bỏ qua đáp án không đổi, và backoff có jitter khi gặp 429/lỗi mạng.
 */
export class AutosaveBatchScheduler {
  private readonly pending = new Map<string, QueuedAnswerPatch>();
  private readonly lastSaved = new Map<string, AnswerSnapshot>();
  private readonly latestRevByQ = new Map<string, number>();
  private revision = 0;
  private batchTimer: unknown = null;
  private retryTimer: unknown = null;
  private firstDirtyAtMs: number | null = null;
  private retryAttempt = 0;
  private retryAfterUntilMs = 0;
  private stopped = false;
  private inFlight = false;
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly timers: BatchSchedulerTimerApi;
  private readonly onFlush: (items: QueuedAnswerPatch[]) => Promise<BatchFlushResult>;

  constructor(options: {
    debounceMs?: number;
    maxWaitMs?: number;
    timers: BatchSchedulerTimerApi;
    onFlush: (items: QueuedAnswerPatch[]) => Promise<BatchFlushResult>;
    initialSaved?: Record<string, AnswerSnapshot>;
  }) {
    this.debounceMs = options.debounceMs ?? ANSWER_BATCH_DEBOUNCE_MS;
    this.maxWaitMs = options.maxWaitMs ?? ANSWER_BATCH_MAX_WAIT_MS;
    this.timers = options.timers;
    this.onFlush = options.onFlush;
    if (options.initialSaved) {
      for (const [qId, snap] of Object.entries(options.initialSaved)) {
        this.lastSaved.set(qId, {
          ...snap,
          ...(snap.matchingAnswers
            ? { matchingAnswers: canonicalizeMatchingMap(snap.matchingAnswers) }
            : {}),
        });
      }
    }
  }

  getPendingItems(): QueuedAnswerPatch[] {
    return Array.from(this.pending.values());
  }

  getPendingCount(): number {
    return this.pending.size;
  }

  getRetryAfterUntilMs(): number {
    return this.retryAfterUntilMs;
  }

  isStopped(): boolean {
    return this.stopped;
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.pending.clear();
    this.firstDirtyAtMs = null;
  }

  private clearTimers(): void {
    if (this.batchTimer !== null) {
      this.timers.clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    if (this.retryTimer !== null) {
      this.timers.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  markSaved(questionId: string, snapshot: AnswerSnapshot): void {
    const existing = this.lastSaved.get(questionId);
    if (
      existing?.updatedAtMs !== undefined &&
      snapshot.updatedAtMs !== undefined &&
      snapshot.updatedAtMs < existing.updatedAtMs
    ) {
      return;
    }
    this.lastSaved.set(questionId, {
      ...snapshot,
      ...(snapshot.matchingAnswers
        ? { matchingAnswers: canonicalizeMatchingMap(snapshot.matchingAnswers) }
        : {}),
    });
  }

  enqueue(input: {
    questionId: string;
    questionType: QuestionKind;
    choiceId?: string;
    textAnswer?: string;
    matchingAnswers?: Record<string, string>;
    lockPractice?: boolean;
    isDraft?: boolean;
    timeSpentSeconds: number;
    clientUpdatedAt?: number;
  }): boolean {
    if (this.stopped) return false;

    const baseline = this.lastSaved.get(input.questionId);
    if (baseline?.locked) {
      this.pending.delete(input.questionId);
      return false;
    }

    const candidate: AnswerSnapshot =
      input.questionType === "ESSAY"
        ? { textAnswer: input.textAnswer ?? "", locked: Boolean(input.lockPractice) }
        : input.questionType === "MATCHING"
        ? {
            matchingAnswers: canonicalizeMatchingMap(input.matchingAnswers),
            locked: Boolean(input.lockPractice),
          }
        : { choiceId: input.choiceId ?? null, locked: Boolean(input.lockPractice) };

    if (!hasAnswerChanged(input.questionType, candidate, baseline)) {
      this.pending.delete(input.questionId);
      if (this.pending.size === 0) {
        this.firstDirtyAtMs = null;
        if (this.batchTimer !== null) {
          this.timers.clearTimeout(this.batchTimer);
          this.batchTimer = null;
        }
      }
      return false;
    }

    const now = this.timers.now();
    const rev = ++this.revision;
    this.latestRevByQ.set(input.questionId, rev);
    this.pending.set(input.questionId, {
      questionId: input.questionId,
      questionType: input.questionType,
      revision: rev,
      clientUpdatedAt: input.clientUpdatedAt ?? now,
      ...(input.choiceId !== undefined ? { choiceId: input.choiceId } : {}),
      ...(input.textAnswer !== undefined ? { textAnswer: input.textAnswer } : {}),
      ...(input.matchingAnswers !== undefined
        ? { matchingAnswers: canonicalizeMatchingMap(input.matchingAnswers) }
        : {}),
      ...(input.lockPractice !== undefined
        ? { lockPractice: input.lockPractice }
        : {}),
      ...(input.isDraft !== undefined ? { isDraft: input.isDraft } : {}),
      timeSpentSeconds: input.timeSpentSeconds,
    });

    if (this.firstDirtyAtMs === null) {
      this.firstDirtyAtMs = now;
    }

    if (now < this.retryAfterUntilMs) {
      if (this.retryTimer === null) {
        const waitMs = Math.max(50, this.retryAfterUntilMs - now);
        this.retryTimer = this.timers.setTimeout(() => {
          this.retryTimer = null;
          void this.flush();
        }, waitMs);
      }
      return true;
    }

    if (this.batchTimer !== null) {
      this.timers.clearTimeout(this.batchTimer);
    }
    const elapsed = now - this.firstDirtyAtMs;
    const remainingMax = Math.max(0, this.maxWaitMs - elapsed);
    const delayMs = Math.min(this.debounceMs, remainingMax);
    this.batchTimer = this.timers.setTimeout(() => {
      this.batchTimer = null;
      void this.flush();
    }, delayMs);
    return true;
  }

  async flush(forceIgnoreBackoff = false): Promise<BatchFlushResult> {
    if (this.stopped) return { ok: false, finished: true };
    if (this.batchTimer !== null) {
      this.timers.clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    const now = this.timers.now();
    if (!forceIgnoreBackoff && now < this.retryAfterUntilMs) {
      return { ok: false, retryable: true };
    }
    if (this.inFlight || this.pending.size === 0) {
      return { ok: this.pending.size === 0 };
    }

    this.firstDirtyAtMs = null;
    this.inFlight = true;
    const batch = Array.from(this.pending.values());
    const sentRevs = new Map(batch.map((item) => [item.questionId, item.revision]));

    try {
      const res = await this.onFlush(batch);
      if (res.finished) {
        this.stop();
        return res;
      }

      if (res.ok) {
        this.retryAttempt = 0;
        this.retryAfterUntilMs = 0;
        const doneIds = new Set([
          ...(res.savedQuestionIds ?? batch.map((b) => b.questionId)),
          ...(res.lockedQuestionIds ?? []),
          ...(res.conflictQuestionIds ?? []),
        ]);
        for (const item of batch) {
          if (!doneIds.has(item.questionId)) continue;
          if (this.latestRevByQ.get(item.questionId) === sentRevs.get(item.questionId)) {
            this.pending.delete(item.questionId);
            if (!(res.conflictQuestionIds ?? []).includes(item.questionId)) {
              this.markSaved(item.questionId, {
                ...(item.choiceId !== undefined ? { choiceId: item.choiceId } : {}),
                ...(item.textAnswer !== undefined ? { textAnswer: item.textAnswer } : {}),
                ...(item.matchingAnswers !== undefined
                  ? { matchingAnswers: item.matchingAnswers }
                  : {}),
                ...(res.lockedQuestionIds?.includes(item.questionId)
                  ? { locked: true }
                  : {}),
                updatedAtMs: item.clientUpdatedAt,
              });
            }
          }
        }
        if (this.pending.size > 0 && !this.stopped) {
          this.firstDirtyAtMs = this.timers.now();
          this.batchTimer = this.timers.setTimeout(() => {
            this.batchTimer = null;
            void this.flush();
          }, this.debounceMs);
        }
        return res;
      }

      if (res.retryable) {
        const delayMs = computeRetryDelayMs({
          attempt: this.retryAttempt,
          retryAfterHeader: res.retryAfterHeader,
          random: this.timers.random ? this.timers.random() : undefined,
          nowMs: this.timers.now(),
        });
        this.retryAttempt += 1;
        this.retryAfterUntilMs = this.timers.now() + delayMs;
        if (this.retryTimer !== null) {
          this.timers.clearTimeout(this.retryTimer);
        }
        this.retryTimer = this.timers.setTimeout(() => {
          this.retryTimer = null;
          void this.flush();
        }, delayMs);
      }
      return res;
    } finally {
      this.inFlight = false;
    }
  }
}
