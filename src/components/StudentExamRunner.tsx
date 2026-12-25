"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Flag,
  Layers,
  Loader2,
  PenLine,
  RotateCcw,
  Save,
  Send,
  Shuffle,
  WifiOff,
  X,
  XCircle,
  ZoomIn,
} from "lucide-react";
import {
  computeMatchingRatio,
  formatDuration,
  isEssayAutoMatch,
} from "@/lib/grading";
import { useScrollLock } from "@/lib/scroll-lock";
import { stripDocumentHeaderFooterNoise } from "@/lib/question-text-sanitizer";
import {
  getEssaySubtypeLabel,
  resolveEffectiveEssaySubtype,
  SECTION_LABELS,
  SECTION_ORDER,
} from "@/lib/exam-sections";
import {
  EssaySubtypeKind,
  MatchingPairItem,
  QuestionKind,
} from "@/lib/parsers/types";
import {
  SKILL_NAV_META,
  extractUnitFromExamTitle,
  summarizeExamUnits,
  type StudentExamUnitInfo,
  type StudentSkillNavExamSummary,
} from "@/lib/student-skill-nav";
import { AudioListeningPlayer } from "./AudioListeningPlayer";
import { QuestionBugButton } from "./FeedbackModal";
import { SentenceRewriteInput } from "./SentenceRewriteInput";
import type { RewritePhraseChip } from "@/lib/sentence-rewrite";
import { ThemeModeSwitcher } from "./ColorThemeProvider";
import { StudentPinnedSkillBar } from "./StudentPinnedSkillBar";
import { AnimatedSelect } from "./AnimatedSelect";
import { useToast } from "./ToastProvider";
import { dispatchPetReaction } from "@/lib/pet-events";
import {
  PROTECTED_SHORTCUT_LABELS,
  classifyProtectedContentShortcut,
  isEditableContentTarget,
  isPageWideProtectedShortcut,
} from "@/lib/content-protection";
import type { IncomingTabSwitchEvent } from "@/lib/tab-switch-log";
import {
  ANSWER_BATCH_DEBOUNCE_MS,
  ANSWER_BATCH_MAX_ITEMS,
  ANSWER_BATCH_MAX_WAIT_MS,
  KEEPALIVE_DEDUPE_WINDOW_MS,
  MAX_KEEPALIVE_BODY_BYTES,
  canonicalizeMatchingMap,
  computeRetryDelayMs,
  createCrossTabChannelName,
  createCrossTabStorageKey,
  hasAnswerChanged,
  isFirewallChallengeResponse,
  isRetryableSaveStatus,
  shouldAcceptRemoteAnswer,
  type AnswerSnapshot,
  type AutosaveFeedback,
  type CrossTabAttemptMessage,
  type ExamSaveStatus,
  type QueuedAnswerPatch,
} from "@/lib/exam-autosave";

export interface RunnerChoice {
  id: string;
  displayLabel: string;
  content: string;
}

export interface RunnerFeedback {
  isCorrect: boolean;
  correctChoiceId: string | null;
  correctDisplayLabel: string;
  explanation: string;
}

export interface RunnerSectionInfo {
  id: string;
  type: QuestionKind;
  title: string;
  points: number;
  orderIndex: number;
}

export interface RunnerPracticeKey {
  correctChoiceId?: string | null;
  fallbackCorrectLabel?: string;
  sampleAnswer?: string;
  acceptableAnswers?: string[];
  matchingPairs?: MatchingPairItem[];
  explanation: string;
}

export interface RunnerQuestion {
  id: string;
  displayNumber: number;
  questionType: QuestionKind;
  unitKey?: string | null;
  unitLabel?: string | null;
  unitOrder?: number | null;
  readingPassage?: string | null;
  essaySubtype?: EssaySubtypeKind | null;
  essayPromptHint?: string | null;
  rewriteChips?: RewritePhraseChip[];
  content: string;
  selectedChoiceId: string | null;
  textAnswer?: string;
  matchingAnswers?: Record<string, string>;
  matchingLeftItems?: Array<{ id: string; left: string }>;
  matchingRightOptions?: string[];
  audioKey?: string | null;
  audioFileName?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  timeSpentSeconds?: number;
  answeredAt?: string | null;
  isUnsure?: boolean;
  choices: RunnerChoice[];
  practiceKey?: RunnerPracticeKey;
  feedback: RunnerFeedback | null;
}

export interface RunnerPremiumShuffleState {
  enabled: boolean;
  isPractice: boolean;
  shuffleQuestionsApplied: boolean;
  shuffleChoicesApplied: boolean;
  preferredShuffleQuestions: boolean;
  preferredShuffleChoices: boolean;
  unsureQuestionIds: string[];
}

export interface RunnerAttemptData {
  id: string;
  attemptNumber: number;
  startedAt: string;
  expiresAt: string;
  serverNow: string;
  tabSwitchCount?: number;
  resumeQuestionId?: string | null;
  audioPlayMap: Record<string, number>;
  dailyAttempts?: {
    usedToday: number;
    dailyLimit: number;
    remainingToday: number;
    isPremium: boolean;
  };
  premiumShuffle?: RunnerPremiumShuffleState;
  sections: RunnerSectionInfo[];
  exam: {
    id: string;
    title: string;
    subject: string;
    language?: string;
    durationMinutes: number;
    displayMode: "ONE_BY_ONE" | "ALL_IN_ONE";
    revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
    antiCheatMode?: string;
    blockCopyPaste?: boolean;
    allowPremiumShuffle?: boolean;
  };
  questions: RunnerQuestion[];
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot() {
  return true;
}

function isQuestionAnswered(q: RunnerQuestion): boolean {
  if (q.questionType === "ESSAY") {
    return Boolean(q.textAnswer?.trim());
  }
  if (q.questionType === "MATCHING") {
    const leftCount = q.matchingLeftItems?.length || 0;
    const filledCount = Object.values(q.matchingAnswers || {}).filter((v) =>
      Boolean(v?.trim())
    ).length;
    return leftCount > 0 && filledCount === leftCount;
  }
  return Boolean(q.selectedChoiceId);
}

const SECTION_ACCENT: Record<QuestionKind, string> = {
  MULTIPLE_CHOICE: "border-blue-200 bg-blue-50/70 text-blue-950",
  READING: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
  LISTENING: "border-indigo-200 bg-indigo-50/70 text-indigo-950",
  ESSAY: "border-purple-200 bg-purple-50/70 text-purple-950",
  MATCHING: "border-amber-200 bg-amber-50/70 text-amber-950",
};

interface ExamUiMotionState {
  pulseTimer: ReturnType<typeof setTimeout> | null;
  scrollRaf: number | null;
  cancelGlide: (() => void) | null;
}

/** Smoothly glides the viewport to bring a question card below the sticky header. */
function glideWindowToElement(
  el: HTMLElement,
  ctl: ExamUiMotionState,
  hasSkillBar = false
) {
  if (typeof window === "undefined") return;

  const rect = el.getBoundingClientRect();
  const stickyHeader = document.querySelector<HTMLElement>(
    '[data-testid="student-exam-sticky-header"]'
  );
  const measuredSticky = stickyHeader
    ? Math.ceil(stickyHeader.getBoundingClientRect().height) + 14
    : 0;
  const offset =
    measuredSticky > 0
      ? measuredSticky
      : hasSkillBar
      ? Math.min(220, Math.max(176, Math.round(window.innerHeight * 0.24)))
      : Math.min(120, Math.max(92, Math.round(window.innerHeight * 0.16)));
  const targetY = Math.max(0, window.scrollY + rect.top - offset);

  if (ctl.cancelGlide) {
    ctl.cancelGlide();
  }

  if (typeof window.requestAnimationFrame !== "function") {
    window.scrollTo({ top: targetY, behavior: "auto" });
    return;
  }

  const startY = window.scrollY;
  const distance = targetY - startY;
  if (Math.abs(distance) < 4) {
    return;
  }

  const duration = Math.min(
    680,
    Math.max(320, Math.round(Math.abs(distance) * 0.22))
  );
  let startTime: number | null = null;

  const cleanup = () => {
    if (ctl.scrollRaf !== null) {
      cancelAnimationFrame(ctl.scrollRaf);
      ctl.scrollRaf = null;
    }
    window.removeEventListener("wheel", cleanup);
    window.removeEventListener("touchstart", cleanup);
    if (ctl.cancelGlide === cleanup) {
      ctl.cancelGlide = null;
    }
  };

  ctl.cancelGlide = cleanup;
  window.addEventListener("wheel", cleanup, { passive: true, once: true });
  window.addEventListener("touchstart", cleanup, { passive: true, once: true });

  const step = (now: number) => {
    if (startTime === null) startTime = now;
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / duration);
    const eased =
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    window.scrollTo(0, startY + distance * eased);
    if (t < 1) {
      ctl.scrollRaf = requestAnimationFrame(step);
    } else {
      cleanup();
    }
  };

  ctl.scrollRaf = requestAnimationFrame(step);
}

export function StudentExamRunner({
  initialAttempt,
  courseExams = [],
  initialSection = null,
  initialUnit = null,
}: {
  initialAttempt: RunnerAttemptData;
  courseExams?: StudentSkillNavExamSummary[];
  initialSection?: QuestionKind | null;
  initialUnit?: string | null;
  equippedPetKey?: string;
  equippedPetName?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const runnerRootRef = useRef<HTMLDivElement>(null);
  const [premiumShuffleEnabled, setPremiumShuffleEnabled] = useState(
    Boolean(initialAttempt.premiumShuffle?.enabled)
  );
  const [shuffleQuestionsApplied, setShuffleQuestionsApplied] = useState(
    Boolean(initialAttempt.premiumShuffle?.shuffleQuestionsApplied)
  );
  const [shuffleChoicesApplied, setShuffleChoicesApplied] = useState(
    Boolean(initialAttempt.premiumShuffle?.shuffleChoicesApplied)
  );
  const [prefShuffleQuestions, setPrefShuffleQuestions] = useState(
    Boolean(initialAttempt.premiumShuffle?.preferredShuffleQuestions)
  );
  const [prefShuffleChoices, setPrefShuffleChoices] = useState(
    Boolean(initialAttempt.premiumShuffle?.preferredShuffleChoices)
  );
  const [unsureIds, setUnsureIds] = useState<string[]>(
    () => initialAttempt.premiumShuffle?.unsureQuestionIds ?? []
  );
  const [shuffleBusyMode, setShuffleBusyMode] = useState<string | null>(null);
  const [savingShufflePref, setSavingShufflePref] = useState(false);
  const [shufflePrefStatus, setShufflePrefStatus] = useState<
    "idle" | "saved" | "error"
  >("idle");
  const [unsureBusyId, setUnsureBusyId] = useState<string | null>(null);
  const [shuffleNotice, setShuffleNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const stickyHeaderRef = useRef<HTMLDivElement>(null);
  const correctStreakRef = useRef(0);
  const wrongStreakRef = useRef(0);

  const triggerPetFeedback = useCallback((isCorrect: boolean | null) => {
    if (isCorrect === true) {
      correctStreakRef.current += 1;
      wrongStreakRef.current = 0;
      const streak = correctStreakRef.current;
      if (streak >= 2) {
        dispatchPetReaction({
          mood: "happy",
          emotion: "joy",
          celebrate: true,
          hearts: true,
          clearSulk: true,
          message: `Chuỗi ${streak} câu đúng liên tiếp! Đỉnh quá! 💖✨`,
          durationMs: 3600,
        });
      } else {
        dispatchPetReaction({
          mood: "happy",
          clearSulk: true,
          hearts: true,
          message: "Đúng rồi! Giỏi quá! 🎉",
          durationMs: 3000,
        });
      }
    } else if (isCorrect === false) {
      wrongStreakRef.current += 1;
      correctStreakRef.current = 0;
      if (wrongStreakRef.current >= 3) {
        dispatchPetReaction({
          mood: "sad",
          emotion: "sulk",
          message: "Sai liên tiếp 3 câu rồi, mình bình tĩnh đọc kỹ lại nhé...",
          durationMs: 3800,
        });
      } else {
        dispatchPetReaction({
          mood: "sad",
          message: "Tiếc quá, xem giải thích nhé!",
          durationMs: 3200,
        });
      }
    } else {
      dispatchPetReaction({
        mood: "idle",
        clearSulk: true,
        message: null,
        durationMs: 0,
      });
    }
  }, []);
  const [questions, setQuestions] = useState<RunnerQuestion[]>(
    initialAttempt.questions
  );
  const [audioPlayMap, setAudioPlayMap] = useState<Record<string, number>>(
    initialAttempt.audioPlayMap || {}
  );
  const presentTypesInAttempt = useMemo(() => {
    const order: QuestionKind[] = [];
    for (const q of initialAttempt.questions) {
      if (!order.includes(q.questionType)) {
        order.push(q.questionType);
      }
    }
    return order;
  }, [initialAttempt.questions]);

  const attemptCountsByType = useMemo(() => {
    const counts: Partial<Record<QuestionKind, number>> = {};
    for (const q of initialAttempt.questions) {
      counts[q.questionType] = (counts[q.questionType] ?? 0) + 1;
    }
    return counts;
  }, [initialAttempt.questions]);

  const currentAttemptUnits = useMemo<StudentExamUnitInfo[]>(() => {
    const hasPreassigned = initialAttempt.questions.some(
      (q) => Boolean(q.unitKey && q.unitLabel)
    );
    if (!hasPreassigned) {
      return summarizeExamUnits(initialAttempt.questions);
    }
    const buckets = new Map<string, StudentExamUnitInfo>();
    for (const q of initialAttempt.questions) {
      if (!q.unitKey || !q.unitLabel) continue;
      let bucket = buckets.get(q.unitKey);
      if (!bucket) {
        bucket = {
          unitKey: q.unitKey,
          label: q.unitLabel,
          sortOrder: typeof q.unitOrder === "number" ? q.unitOrder : 999,
          questionCount: 0,
          questionCountsByType: {},
          isExplicitUnit: q.unitKey.startsWith("unit-"),
        };
        buckets.set(q.unitKey, bucket);
      }
      bucket.questionCount += 1;
      bucket.questionCountsByType[q.questionType] =
        (bucket.questionCountsByType[q.questionType] ?? 0) + 1;
    }
    return Array.from(buckets.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [initialAttempt.questions]);

  const examTitleUnitKey = useMemo(
    () => extractUnitFromExamTitle(initialAttempt.exam.title)?.unitKey ?? null,
    [initialAttempt.exam.title]
  );

  const courseHasDistinctUnitExams = useMemo(() => {
    const keys = new Set(
      courseExams
        .map((ex) => extractUnitFromExamTitle(ex.title)?.unitKey)
        .filter((k): k is string => Boolean(k))
    );
    return keys.size >= 2;
  }, [courseExams]);

  const resolvedInitialUnit =
    initialUnit && currentAttemptUnits.some((u) => u.unitKey === initialUnit)
      ? initialUnit
      : null;

  const resumeTargetQuestion = useMemo(() => {
    const rId = initialAttempt.resumeQuestionId;
    if (!rId) return null;
    return initialAttempt.questions.find((q) => q.id === rId) ?? null;
  }, [initialAttempt.questions, initialAttempt.resumeQuestionId]);

  const initialSectionCandidate =
    initialSection && presentTypesInAttempt.includes(initialSection)
      ? initialSection
      : resumeTargetQuestion
      ? resumeTargetQuestion.questionType
      : presentTypesInAttempt[0] ?? null;

  const resolvedInitialSection = (() => {
    if (!resolvedInitialUnit) return initialSectionCandidate;
    const unitQs = initialAttempt.questions.filter(
      (q) => q.unitKey === resolvedInitialUnit
    );
    if (
      unitQs.length > 0 &&
      (!initialSectionCandidate ||
        !unitQs.some((q) => q.questionType === initialSectionCandidate))
    ) {
      return unitQs[0].questionType;
    }
    return initialSectionCandidate;
  })();

  const [selectedSection, setSelectedSection] = useState<
    QuestionKind | "ALL" | null
  >(resolvedInitialSection);
  const [selectedUnitKey, setSelectedUnitKey] = useState<string | null>(
    resolvedInitialUnit
  );
  const [currentIdx, setCurrentIdx] = useState(() => {
    if (initialAttempt.exam.displayMode === "ONE_BY_ONE") {
      if (!resolvedInitialSection && !resolvedInitialUnit && resumeTargetQuestion) {
        const rIdx = initialAttempt.questions.findIndex(
          (q) => q.id === resumeTargetQuestion.id
        );
        if (rIdx >= 0) return rIdx;
      }
      if (resolvedInitialSection || resolvedInitialUnit) {
        const bothIdx = initialAttempt.questions.findIndex(
          (q) =>
            (!resolvedInitialSection || q.questionType === resolvedInitialSection) &&
            (!resolvedInitialUnit || q.unitKey === resolvedInitialUnit)
        );
        if (bothIdx >= 0) return bothIdx;
        if (resolvedInitialSection) {
          const secIdx = initialAttempt.questions.findIndex(
            (q) => q.questionType === resolvedInitialSection
          );
          if (secIdx >= 0) return secIdx;
        }
      }
    }
    return 0;
  });
  const [activeQuestionId, setActiveQuestionId] = useState<string>(() => {
    if (!initialSection && !resolvedInitialUnit && resumeTargetQuestion) {
      return resumeTargetQuestion.id;
    }
    if (resolvedInitialSection || resolvedInitialUnit) {
      const bothQ = initialAttempt.questions.find(
        (q) =>
          (!resolvedInitialSection || q.questionType === resolvedInitialSection) &&
          (!resolvedInitialUnit || q.unitKey === resolvedInitialUnit)
      );
      if (bothQ) return bothQ.id;
      if (resolvedInitialSection) {
        const secQ = initialAttempt.questions.find(
          (q) => q.questionType === resolvedInitialSection
        );
        if (secQ) return secQ.id;
      }
    }
    return initialAttempt.questions[0]?.id ?? "";
  });
  const [pulseQuestionId, setPulseQuestionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const [saveError, setSaveError] = useState("");
  const [saveStatus, setSaveStatus] = useState<ExamSaveStatus>(() =>
    initialAttempt.questions.some(isQuestionAnswered) ? "saved" : "idle"
  );
  const [firewallChallengeBlocked, setFirewallChallengeBlocked] = useState(false);
  const [antiCheatWarning, setAntiCheatWarning] = useState("");
  const [tabSwitchCount, setTabSwitchCount] = useState(
    initialAttempt.tabSwitchCount ?? 0
  );
  const lastTabReportMsRef = useRef(0);
  const [matchingDupError, setMatchingDupError] = useState<
    Record<string, string>
  >({});
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);
  const [zoomedImage, setZoomedImage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const confirmModalRef = useRef<HTMLDivElement | null>(null);
  const zoomedModalRef = useRef<HTMLDivElement | null>(null);
  useScrollLock(confirmOpen, {
    containerRef: confirmModalRef,
    onEscape: () => setConfirmOpen(false),
  });
  useScrollLock(Boolean(zoomedImage), {
    containerRef: zoomedModalRef,
    onEscape: () => setZoomedImage(null),
  });
  const [questionSecondsMap, setQuestionSecondsMap] = useState<
    Record<string, number>
  >(() =>
    Object.fromEntries(
      initialAttempt.questions
        .filter(
          (q) => typeof q.timeSpentSeconds === "number" && q.timeSpentSeconds > 0
        )
        .map((q) => [q.id, q.timeSpentSeconds as number])
    )
  );

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(
      0,
      Math.floor(
        (new Date(initialAttempt.expiresAt).getTime() -
          new Date(initialAttempt.serverNow).getTime()) /
          1000
      )
    )
  );
  const autoSubmittedRef = useRef(false);
  const attemptFinishedRef = useRef(false);
  const storageKey = `fbu_attempt_${initialAttempt.id}`;
  const tabSwitchStorageKey = `fbu_tab_events_${initialAttempt.id}`;
  const lastQuestionStorageKey = `fbu_attempt_pos_${initialAttempt.id}`;
  const activeQuestionIdRef = useRef<string>(activeQuestionId);
  const lastLeaveBeaconAtRef = useRef<number>(0);
  const sendLeaveBeaconRef = useRef<((reason: string) => void) | null>(null);
  const resumeScrolledRef = useRef(false);
  const activeTabLeaveRef = useRef<{
    id: string;
    leftAtMs: number;
    reason: string;
  } | null>(null);
  const pendingTabEventsRef = useRef<Map<string, IncomingTabSwitchEvent>>(
    new Map()
  );
  const tabEventSeqRef = useRef(0);
  const isUnloadingRef = useRef(false);
  const unloadResetTimerRef = useRef<number | null>(null);
  const tabSyncInFlightRef = useRef(false);
  const lastKeepaliveTabSyncRef = useRef<{ sig: string; atMs: number }>({
    sig: "",
    atMs: 0,
  });
  const flushTabSwitchEventsOnlyRef = useRef<
    ((options?: { keepalive?: boolean }) => Promise<boolean>) | null
  >(null);
  const crossTabChannelName = createCrossTabChannelName(initialAttempt.id);
  const crossTabStorageKey = createCrossTabStorageKey(initialAttempt.id);
  const tabIdRef = useRef<string>("");
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const serverOffsetMsRef = useRef<number>(0);
  const questionsRef = useRef<RunnerQuestion[]>(questions);
  const pendingBatchRef = useRef<Map<string, QueuedAnswerPatch>>(new Map());
  const batchTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const retryAfterUntilRef = useRef<number>(0);
  const autoSubmitRetryAfterRef = useRef<number>(0);
  const autoSubmitRetryAttemptRef = useRef<number>(0);
  const batchFirstDirtyAtRef = useRef<number | null>(null);
  const batchRevisionRef = useRef<number>(0);
  const latestRevisionByQRef = useRef<Record<string, number>>({});
  const batchInFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const flushPendingBatchRef = useRef<
    ((options?: {
      keepalive?: boolean;
      silent?: boolean;
      forceIgnoreBackoff?: boolean;
    }) => Promise<boolean>) | null
  >(null);
  const lastKeepaliveFlushRef = useRef<{ sig: string; atMs: number }>({
    sig: "",
    atMs: 0,
  });
  const lastSavedSnapshotRef = useRef<Record<string, AnswerSnapshot>>(
    Object.fromEntries(
      initialAttempt.questions.map((q) => {
        const parsedTs = q.answeredAt ? Date.parse(q.answeredAt) : NaN;
        const updatedAtMs = Number.isFinite(parsedTs) ? parsedTs : undefined;
        if (q.questionType === "ESSAY") {
          return [
            q.id,
            {
              textAnswer: q.textAnswer || "",
              locked: Boolean(q.feedback),
              updatedAtMs,
            },
          ];
        }
        if (q.questionType === "MATCHING") {
          return [
            q.id,
            {
              matchingAnswers: canonicalizeMatchingMap(q.matchingAnswers),
              locked: Boolean(q.feedback),
              updatedAtMs,
            },
          ];
        }
        return [
          q.id,
          {
            choiceId: q.selectedChoiceId ?? null,
            locked: Boolean(q.feedback),
            updatedAtMs,
          },
        ];
      })
    )
  );
  const spentSecondsMapRef = useRef<Record<string, number>>(
    Object.fromEntries(
      initialAttempt.questions
        .filter(
          (q) => typeof q.timeSpentSeconds === "number" && q.timeSpentSeconds > 0
        )
        .map((q) => [q.id, q.timeSpentSeconds as number])
    )
  );
  const spentMsMapRef = useRef<Record<string, number>>(
    Object.fromEntries(
      initialAttempt.questions
        .filter(
          (q) => typeof q.timeSpentSeconds === "number" && q.timeSpentSeconds > 0
        )
        .map((q) => [q.id, (q.timeSpentSeconds as number) * 1000])
    )
  );
  const activeFocusRef = useRef<{ questionId: string; sinceMs: number } | null>(
    null
  );
  const paletteScrollRef = useRef<HTMLDivElement | null>(null);
  const paletteBtnMapRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const motionCtlRef = useRef<ExamUiMotionState>({
    pulseTimer: null,
    scrollRaf: null,
    cancelGlide: null,
  });

  useEffect(() => {
    const ctl = motionCtlRef.current;
    return () => {
      if (ctl.pulseTimer) clearTimeout(ctl.pulseTimer);
      if (ctl.cancelGlide) ctl.cancelGlide();
    };
  }, []);

  const offlineCacheRef = useRef<Record<
    string,
    {
      choiceId?: string;
      textAnswer?: string;
      matchingAnswers?: Record<string, string>;
      lockPractice?: boolean;
      timeSpentSeconds?: number;
    }
  > | null>(null);
  const offlineWriteTimerRef = useRef<number | null>(null);

  const flushOfflineStorageNow = useCallback(() => {
    if (offlineWriteTimerRef.current !== null) {
      window.clearTimeout(offlineWriteTimerRef.current);
      offlineWriteTimerRef.current = null;
    }
    const cache = offlineCacheRef.current;
    if (!cache) return;
    try {
      if (Object.keys(cache).length === 0) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify(cache));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey]);

  const readOfflineMap = useCallback((): Record<
    string,
    {
      choiceId?: string;
      textAnswer?: string;
      matchingAnswers?: Record<string, string>;
      lockPractice?: boolean;
      timeSpentSeconds?: number;
    }
  > => {
    if (offlineCacheRef.current !== null) {
      return { ...offlineCacheRef.current };
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        offlineCacheRef.current = {};
        return {};
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: Record<
        string,
        {
          choiceId?: string;
          textAnswer?: string;
          matchingAnswers?: Record<string, string>;
          lockPractice?: boolean;
          timeSpentSeconds?: number;
        }
      > = {};
      for (const [qId, val] of Object.entries(parsed)) {
        if (typeof val === "string") {
          out[qId] = { choiceId: val };
        } else if (val && typeof val === "object") {
          out[qId] = val as {
            choiceId?: string;
            textAnswer?: string;
            matchingAnswers?: Record<string, string>;
            lockPractice?: boolean;
            timeSpentSeconds?: number;
          };
        }
      }
      offlineCacheRef.current = out;
      return { ...out };
    } catch {
      offlineCacheRef.current = {};
      return {};
    }
  }, [storageKey]);

  const saveOfflinePending = useCallback(
    (
      questionId: string,
      patch: {
        choiceId?: string;
        textAnswer?: string;
        matchingAnswers?: Record<string, string>;
        lockPractice?: boolean;
        timeSpentSeconds?: number;
      },
      immediate = false
    ) => {
      const map = readOfflineMap();
      map[questionId] = { ...(map[questionId] || {}), ...patch };
      offlineCacheRef.current = map;
      if (immediate) {
        flushOfflineStorageNow();
        return;
      }
      if (offlineWriteTimerRef.current === null && typeof window !== "undefined") {
        offlineWriteTimerRef.current = window.setTimeout(() => {
          flushOfflineStorageNow();
        }, 400);
      }
    },
    [flushOfflineStorageNow, readOfflineMap]
  );

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  useEffect(() => {
    serverOffsetMsRef.current =
      new Date(initialAttempt.serverNow).getTime() - Date.now();
    if (!tabIdRef.current) {
      tabIdRef.current = `tab_${Math.random().toString(36).slice(2)}_${Date.now()}`;
    }
  }, [initialAttempt.serverNow]);

  const getServerNowMs = useCallback(
    () => Date.now() + serverOffsetMsRef.current,
    []
  );

  const broadcastCrossTab = useCallback(
    (msg: CrossTabAttemptMessage) => {
      try {
        if (broadcastChannelRef.current) {
          broadcastChannelRef.current.postMessage(msg);
        } else if (typeof window !== "undefined") {
          localStorage.setItem(crossTabStorageKey, JSON.stringify(msg));
        }
      } catch {
        // ignore storage / BroadcastChannel errors
      }
    },
    [crossTabStorageKey]
  );

  const clearOfflinePending = useCallback(
    (questionId: string) => {
      const map = readOfflineMap();
      if (!(questionId in map)) return;
      delete map[questionId];
      offlineCacheRef.current = map;
      flushOfflineStorageNow();
    },
    [flushOfflineStorageNow, readOfflineMap]
  );

  const persistPendingTabEvents = useCallback(() => {
    try {
      const list = Array.from(pendingTabEventsRef.current.values()).slice(-100);
      if (list.length === 0) {
        localStorage.removeItem(tabSwitchStorageKey);
      } else {
        localStorage.setItem(tabSwitchStorageKey, JSON.stringify(list));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [tabSwitchStorageKey]);

  const buildTabSwitchEventsPayload = useCallback(
    (closeActive = false): IncomingTabSwitchEvent[] => {
      if (closeActive && activeTabLeaveRef.current) {
        const active = activeTabLeaveRef.current;
        activeTabLeaveRef.current = null;
        const returnedAtMs = getServerNowMs();
        const safeLeftMs = Math.min(active.leftAtMs, returnedAtMs);
        const durationSeconds = Math.max(
          0,
          Math.round((returnedAtMs - safeLeftMs) / 1000)
        );
        pendingTabEventsRef.current.set(active.id, {
          id: active.id,
          leftAt: new Date(safeLeftMs).toISOString(),
          returnedAt: new Date(returnedAtMs).toISOString(),
          durationSeconds,
          reason: active.reason,
        });
        persistPendingTabEvents();
      }
      return Array.from(pendingTabEventsRef.current.values()).slice(-100);
    },
    [getServerNowMs, persistPendingTabEvents]
  );

  const clearConfirmedTabEvents = useCallback(
    (sentSnapshots: Map<string, string>) => {
      if (sentSnapshots.size === 0) return;
      let removedAnyTab = false;
      for (const [evKey, snap] of sentSnapshots.entries()) {
        const cur = pendingTabEventsRef.current.get(evKey);
        // Giữ lại các sự kiện chưa có giờ quay lại (returnedAt === null) trong sessionStorage
        // để nếu trình duyệt/điện thoại reload hoặc khôi phục tab giữa chừng vẫn chốt được đúng thời lượng rời.
        if (!cur || !cur.returnedAt) continue;
        const curSnap = `${cur.returnedAt ?? "OPEN"}|${cur.reason ?? ""}`;
        if (curSnap === snap) {
          pendingTabEventsRef.current.delete(evKey);
          removedAnyTab = true;
        }
      }
      if (removedAnyTab) {
        persistPendingTabEvents();
      }
    },
    [persistPendingTabEvents]
  );

  const flushTabSwitchEventsOnly = useCallback(
    async (options?: { keepalive?: boolean }): Promise<boolean> => {
      if (attemptFinishedRef.current) return false;
      if (tabSyncInFlightRef.current && !options?.keepalive) return false;
      const events = Array.from(pendingTabEventsRef.current.values()).slice(-100);
      if (events.length === 0) return false;
      const bodyStr = JSON.stringify({ events, source: "sync" });
      if (options?.keepalive) {
        const nowMs = Date.now();
        if (
          lastKeepaliveTabSyncRef.current.sig === bodyStr &&
          nowMs - lastKeepaliveTabSyncRef.current.atMs < 1500
        ) {
          return true;
        }
        if (bodyStr.length >= MAX_KEEPALIVE_BODY_BYTES) {
          persistPendingTabEvents();
          return false;
        }
        lastKeepaliveTabSyncRef.current = { sig: bodyStr, atMs: nowMs };
      }
      const sentSnapshots = new Map<string, string>(
        events.map((ev) => [
          ev.id || ev.leftAt,
          `${ev.returnedAt ?? "OPEN"}|${ev.reason ?? ""}`,
        ])
      );
      tabSyncInFlightRef.current = true;
      try {
        const res = await fetch(
          `/api/student/attempts/${initialAttempt.id}/tab-switch`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: bodyStr,
            ...(options?.keepalive ? { keepalive: true } : {}),
          }
        );
        const data = await res.json().catch(() => null);
        if (res.ok && data?.tabEventsSaved !== false) {
          clearConfirmedTabEvents(sentSnapshots);
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        tabSyncInFlightRef.current = false;
      }
    },
    [clearConfirmedTabEvents, initialAttempt.id, persistPendingTabEvents]
  );

  useEffect(() => {
    flushTabSwitchEventsOnlyRef.current = flushTabSwitchEventsOnly;
  }, [flushTabSwitchEventsOnly]);

  const openTabLeaveEvent = useCallback(
    (reason: string) => {
      if (
        autoSubmittedRef.current ||
        attemptFinishedRef.current ||
        submitting
      ) {
        return;
      }
      if (activeTabLeaveRef.current) {
        if (
          reason === "Chuyển tab / thu nhỏ trình duyệt" &&
          activeTabLeaveRef.current.reason === "Rời cửa sổ / chuyển ứng dụng"
        ) {
          activeTabLeaveRef.current.reason = reason;
          const existing = pendingTabEventsRef.current.get(
            activeTabLeaveRef.current.id
          );
          if (existing) {
            pendingTabEventsRef.current.set(activeTabLeaveRef.current.id, {
              ...existing,
              reason,
            });
            persistPendingTabEvents();
          }
        }
        return;
      }
      const leftAtMs = getServerNowMs();
      tabEventSeqRef.current += 1;
      const id = `tab_${leftAtMs}_${tabEventSeqRef.current}_${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      activeTabLeaveRef.current = { id, leftAtMs, reason };
      pendingTabEventsRef.current.set(id, {
        id,
        leftAt: new Date(leftAtMs).toISOString(),
        returnedAt: null,
        durationSeconds: null,
        reason,
      });
      if (pendingTabEventsRef.current.size > 100) {
        const firstKey = pendingTabEventsRef.current.keys().next().value;
        if (firstKey) pendingTabEventsRef.current.delete(firstKey);
      }
      persistPendingTabEvents();
      setTabSwitchCount((c) => c + 1);
    },
    [getServerNowMs, persistPendingTabEvents, submitting]
  );

  const closeTabLeaveEvent = useCallback(() => {
    const active = activeTabLeaveRef.current;
    if (!active) return;
    activeTabLeaveRef.current = null;
    const returnedAtMs = getServerNowMs();
    const safeLeftMs = Math.min(active.leftAtMs, returnedAtMs);
    const durationSeconds = Math.max(
      0,
      Math.round((returnedAtMs - safeLeftMs) / 1000)
    );
    pendingTabEventsRef.current.set(active.id, {
      id: active.id,
      leftAt: new Date(safeLeftMs).toISOString(),
      returnedAt: new Date(returnedAtMs).toISOString(),
      durationSeconds,
      reason: active.reason,
    });
    persistPendingTabEvents();

    if ((initialAttempt.exam.antiCheatMode || "WARN_ONLY") !== "OFF") {
      setAntiCheatWarning(
        `Đã ghi nhận chuyển tab / rời trang (${durationSeconds}s) gửi kèm cho giáo viên. Bạn vẫn có thể tiếp tục làm bài bình thường.`
      );
    }
  }, [getServerNowMs, initialAttempt.exam.antiCheatMode, persistPendingTabEvents]);

  const recordInstantTabNoticeEvent = useCallback(
    (reason: string) => {
      if (
        autoSubmittedRef.current ||
        attemptFinishedRef.current ||
        submitting
      ) {
        return;
      }
      const nowMs = getServerNowMs();
      if (nowMs - lastTabReportMsRef.current < 1500) return;
      lastTabReportMsRef.current = nowMs;
      tabEventSeqRef.current += 1;
      const id = `evt_${nowMs}_${tabEventSeqRef.current}_${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const iso = new Date(nowMs).toISOString();
      pendingTabEventsRef.current.set(id, {
        id,
        leftAt: iso,
        returnedAt: iso,
        durationSeconds: 0,
        reason,
      });
      if (pendingTabEventsRef.current.size > 100) {
        const firstKey = pendingTabEventsRef.current.keys().next().value;
        if (firstKey) pendingTabEventsRef.current.delete(firstKey);
      }
      persistPendingTabEvents();
      setTabSwitchCount((c) => c + 1);
      if ((initialAttempt.exam.antiCheatMode || "WARN_ONLY") !== "OFF") {
        setAntiCheatWarning(
          `Đã ghi nhận thao tác "${reason}" gửi kèm cho giáo viên.`
        );
      }
    },
    [
      getServerNowMs,
      initialAttempt.exam.antiCheatMode,
      persistPendingTabEvents,
      submitting,
    ]
  );

  const stopAllAutosave = useCallback(
    (reason: "submitted" | "expired", shouldBroadcast = true) => {
      attemptFinishedRef.current = true;
      autoSubmittedRef.current = true;
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (offlineWriteTimerRef.current !== null) {
        window.clearTimeout(offlineWriteTimerRef.current);
        offlineWriteTimerRef.current = null;
      }
      batchFirstDirtyAtRef.current = null;
      pendingBatchRef.current.clear();
      activeTabLeaveRef.current = null;
      pendingTabEventsRef.current.clear();
      offlineCacheRef.current = {};
      try {
        localStorage.removeItem(storageKey);
        localStorage.removeItem(tabSwitchStorageKey);
        localStorage.removeItem(lastQuestionStorageKey);
        sessionStorage.removeItem(tabSwitchStorageKey);
      } catch {
        // ignore
      }
      if (shouldBroadcast) {
        broadcastCrossTab({
          type: "ATTEMPT_FINISHED",
          attemptId: initialAttempt.id,
          tabId: tabIdRef.current,
          reason,
          atMs: getServerNowMs(),
        });
      }
    },
    [
      broadcastCrossTab,
      getServerNowMs,
      initialAttempt.id,
      lastQuestionStorageKey,
      storageKey,
      tabSwitchStorageKey,
    ]
  );

  const applyLatestServerAnswers = useCallback(
    (
      latestAnswers: Record<
        string,
        {
          choiceId: string | null;
          textAnswer: string | null;
          matchingAnswers: Record<string, string> | null;
          answeredAtMs: number;
          feedback?: AutosaveFeedback | null;
        }
      >
    ) => {
      const entries = Object.entries(latestAnswers);
      if (entries.length === 0) return;

      for (const [qId, remote] of entries) {
        const q = questionsRef.current.find((item) => item.id === qId);
        if (!q) continue;
        const localSnap = lastSavedSnapshotRef.current[qId];
        const isLock = Boolean(remote.feedback);
        if (
          !isLock &&
          !shouldAcceptRemoteAnswer(localSnap?.updatedAtMs, remote.answeredAtMs)
        ) {
          continue;
        }

        const pendingItem = pendingBatchRef.current.get(qId);
        if (
          isLock ||
          !pendingItem ||
          remote.answeredAtMs >= pendingItem.clientUpdatedAt
        ) {
          pendingBatchRef.current.delete(qId);
          clearOfflinePending(qId);
          lastSavedSnapshotRef.current[qId] = {
            ...(q.questionType === "ESSAY"
              ? { textAnswer: remote.textAnswer ?? "" }
              : q.questionType === "MATCHING"
              ? {
                  matchingAnswers: canonicalizeMatchingMap(
                    remote.matchingAnswers
                  ),
                }
              : { choiceId: remote.choiceId ?? null }),
            locked: isLock || Boolean(localSnap?.locked),
            updatedAtMs: remote.answeredAtMs,
          };
          setQuestions((prev) =>
            prev.map((item) =>
              item.id === qId
                ? {
                    ...item,
                    ...(q.questionType === "ESSAY" && remote.textAnswer !== null
                      ? { textAnswer: remote.textAnswer }
                      : {}),
                    ...(q.questionType === "MATCHING" &&
                    remote.matchingAnswers !== null
                      ? { matchingAnswers: remote.matchingAnswers }
                      : {}),
                    ...(q.questionType !== "ESSAY" &&
                    q.questionType !== "MATCHING" &&
                    remote.choiceId !== null
                      ? { selectedChoiceId: remote.choiceId }
                      : {}),
                    ...(remote.feedback ? { feedback: remote.feedback } : {}),
                  }
                : item
            )
          );
        }
      }
    },
    [clearOfflinePending]
  );

  const flushQuestionTiming = useCallback(
    (nextQuestionId?: string, forceOnHide = false) => {
      const now = Date.now();
      const cur = activeFocusRef.current;
      if (
        cur &&
        typeof document !== "undefined" &&
        (!document.hidden || forceOnHide)
      ) {
        const deltaMs = Math.max(0, now - cur.sinceMs);
        if (deltaMs > 0) {
          const totalMs = (spentMsMapRef.current[cur.questionId] || 0) + deltaMs;
          spentMsMapRef.current[cur.questionId] = totalMs;
          spentSecondsMapRef.current[cur.questionId] = Math.round(
            totalMs / 1000
          );
        }
      }
      if (nextQuestionId) {
        activeFocusRef.current = { questionId: nextQuestionId, sinceMs: now };
      } else if (cur) {
        activeFocusRef.current = { questionId: cur.questionId, sinceMs: now };
      }
    },
    []
  );

  const flushPendingBatch = useCallback(
    async (options?: {
      keepalive?: boolean;
      silent?: boolean;
      forceIgnoreBackoff?: boolean;
    }): Promise<boolean> => {
      if (attemptFinishedRef.current) return false;

      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }

      if (
        !options?.forceIgnoreBackoff &&
        Date.now() < retryAfterUntilRef.current
      ) {
        return false;
      }

      if (options?.keepalive) {
        const sig = Array.from(pendingBatchRef.current.values())
          .map((item) => `${item.questionId}:${item.revision}`)
          .sort()
          .join("|");
        const nowMs = Date.now();
        if (
          sig &&
          lastKeepaliveFlushRef.current.sig === sig &&
          nowMs - lastKeepaliveFlushRef.current.atMs < KEEPALIVE_DEDUPE_WINDOW_MS
        ) {
          return true;
        }
        if (sig) {
          lastKeepaliveFlushRef.current = { sig, atMs: nowMs };
        }
      }

      batchFirstDirtyAtRef.current = null;

      while (batchInFlightPromiseRef.current) {
        await batchInFlightPromiseRef.current;
      }

      const scheduleRetryAfterFailure = (retryAfterHeader?: string | null) => {
        const delayMs = computeRetryDelayMs({
          attempt: retryAttemptRef.current,
          retryAfterHeader,
        });
        retryAttemptRef.current += 1;
        retryAfterUntilRef.current = Date.now() + delayMs;
        if (retryTimerRef.current !== null) {
          window.clearTimeout(retryTimerRef.current);
        }
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          if (!attemptFinishedRef.current && pendingBatchRef.current.size > 0) {
            void flushPendingBatchRef.current?.({ silent: true });
          }
        }, delayMs);
      };

      while (pendingBatchRef.current.size > 0 && !attemptFinishedRef.current) {
        // Loại bỏ mọi câu đã trùng bản đã lưu hoặc đã bị khóa qua tab khác trước khi gửi
        for (const [qId, item] of Array.from(pendingBatchRef.current.entries())) {
          const baseline = lastSavedSnapshotRef.current[qId];
          if (baseline?.locked) {
            pendingBatchRef.current.delete(qId);
            clearOfflinePending(qId);
            continue;
          }
          const candidate: AnswerSnapshot =
            item.questionType === "ESSAY"
              ? {
                  textAnswer: item.textAnswer ?? "",
                  locked: Boolean(item.lockPractice),
                }
              : item.questionType === "MATCHING"
              ? {
                  matchingAnswers: canonicalizeMatchingMap(item.matchingAnswers),
                  locked: Boolean(item.lockPractice),
                }
              : {
                  choiceId: item.choiceId ?? null,
                  locked: Boolean(item.lockPractice),
                };
          if (!hasAnswerChanged(item.questionType, candidate, baseline)) {
            pendingBatchRef.current.delete(qId);
            clearOfflinePending(qId);
          }
        }

        if (pendingBatchRef.current.size === 0) {
          setSaveStatus("saved");
          return true;
        }

        const entries = Array.from(pendingBatchRef.current.values());
        setSaveStatus("saving");
        if (!options?.silent) {
          setSaveError("");
          setSavingQuestionId(entries[entries.length - 1].questionId);
        }

        const sentRevisions = new Map<string, number>();
        const payloadItems = entries.map((item) => {
          sentRevisions.set(item.questionId, item.revision);
          return {
            questionId: item.questionId,
            timeSpentSeconds:
              spentSecondsMapRef.current[item.questionId] ?? item.timeSpentSeconds,
            clientUpdatedAt: item.clientUpdatedAt,
            ...(item.choiceId ? { choiceId: item.choiceId } : {}),
            ...(item.textAnswer !== undefined
              ? { textAnswer: item.textAnswer }
              : {}),
            ...(item.matchingAnswers
              ? { matchingAnswers: item.matchingAnswers }
              : {}),
            ...(item.lockPractice ? { lockPractice: true } : {}),
            ...(!item.lockPractice && item.isDraft !== undefined
              ? { isDraft: item.isDraft }
              : {}),
          };
        });

        const tabEventsPayload = buildTabSwitchEventsPayload(false);
        const sentTabSnapshots = new Map<string, string>(
          tabEventsPayload.map((ev) => [
            ev.id || ev.leftAt,
            `${ev.returnedAt ?? "OPEN"}|${ev.reason ?? ""}`,
          ])
        );
        const bodyStr = JSON.stringify({
          answers: payloadItems,
          ...(activeQuestionIdRef.current
            ? { lastQuestionId: activeQuestionIdRef.current }
            : {}),
          ...(tabEventsPayload.length > 0
            ? { tabSwitchEvents: tabEventsPayload }
            : {}),
        });

        // Khi đóng tab/chuyển trang với keepalive mà payload bài Tự luận vượt trần 55KB, tự tách thành nhiều gói nhỏ để không mất đáp án
        if (options?.keepalive && bodyStr.length >= MAX_KEEPALIVE_BODY_BYTES) {
          flushOfflineStorageNow();
          let chunk: typeof payloadItems = [];
          let chunkBytes = 16;
          let sentTabChunk = false;
          for (const pItem of payloadItems) {
            const itemStr = JSON.stringify(pItem);
            if (chunk.length > 0 && chunkBytes + itemStr.length + 2 >= MAX_KEEPALIVE_BODY_BYTES) {
              const includeTabs: boolean =
                !sentTabChunk && tabEventsPayload.length > 0;
              sentTabChunk = sentTabChunk || includeTabs;
              void fetch(`/api/student/attempts/${initialAttempt.id}/answer`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  answers: chunk,
                  ...(includeTabs ? { tabSwitchEvents: tabEventsPayload } : {}),
                }),
                keepalive: true,
              }).catch(() => {});
              chunk = [];
              chunkBytes = 16;
            }
            chunk.push(pItem);
            chunkBytes += itemStr.length + 2;
          }
          if (chunk.length > 0) {
            const includeTabs = !sentTabChunk && tabEventsPayload.length > 0;
            void fetch(`/api/student/attempts/${initialAttempt.id}/answer`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                answers: chunk,
                ...(includeTabs ? { tabSwitchEvents: tabEventsPayload } : {}),
              }),
              keepalive: true,
            }).catch(() => {});
          }
          return true;
        }

        const useKeepalive =
          Boolean(options?.keepalive) && bodyStr.length < MAX_KEEPALIVE_BODY_BYTES;

        const task = (async (): Promise<boolean> => {
          try {
            const res = await fetch(
              `/api/student/attempts/${initialAttempt.id}/answer`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: bodyStr,
                ...(useKeepalive ? { keepalive: true } : {}),
              }
            );

            if (isFirewallChallengeResponse(res)) {
              setFirewallChallengeBlocked(true);
              setSaveStatus("unsaved");
              setSaveError(
                "Hệ thống đang bật lớp kiểm tra bảo mật chống tấn công. Đáp án của bạn đã được lưu tạm trên máy — vui lòng bấm Tải lại trang 1 lần để xác nhận trình duyệt rồi tiếp tục làm bài."
              );
              if (!options?.keepalive) {
                scheduleRetryAfterFailure(res.headers.get("Retry-After"));
              }
              return false;
            }

            const data = await res.json().catch(() => null);

            if (res.status === 409 && (data?.expired || data?.finished)) {
              stopAllAutosave(data?.expired ? "expired" : "submitted", true);
              window.dispatchEvent(new Event("fbu-attempt-submitted"));
              router.replace(`/student/attempts/${initialAttempt.id}/result`);
              return false;
            }

            if (isRetryableSaveStatus(res.status)) {
              setSaveStatus("unsaved");
              setSaveError(
                res.status === 429
                  ? "Máy chủ đang bận tạm thời: đáp án đã được giữ tạm trên trình duyệt và sẽ tự động thử lại sau ít giây."
                  : data?.error ||
                    "Chưa lưu được đáp án do lỗi tạm thời. Hệ thống đã giữ tạm trên máy và sẽ tự thử lại."
              );
              if (!options?.keepalive) {
                scheduleRetryAfterFailure(res.headers.get("Retry-After"));
              }
              return false;
            }

            if (!res.ok) {
              setSaveStatus("unsaved");
              setSaveError(data?.error || "Không thể lưu đáp án.");
              return false;
            }

            retryAttemptRef.current = 0;
            retryAfterUntilRef.current = 0;
            if (retryTimerRef.current !== null) {
              window.clearTimeout(retryTimerRef.current);
              retryTimerRef.current = null;
            }
            setFirewallChallengeBlocked(false);

            if (sentTabSnapshots.size > 0 && data?.tabEventsSaved === true) {
              clearConfirmedTabEvents(sentTabSnapshots);
            }

            const savedIds = new Set<string>(
              Array.isArray(data?.savedQuestionIds)
                ? data.savedQuestionIds
                : payloadItems.map((i) => i.questionId)
            );
            const lockedIds = new Set<string>(
              Array.isArray(data?.lockedQuestionIds) ? data.lockedQuestionIds : []
            );
            const conflictIds = new Set<string>(
              Array.isArray(data?.conflictQuestionIds)
                ? data.conflictQuestionIds
                : []
            );
            const feedbacksMap =
              data?.feedbacks && typeof data.feedbacks === "object"
                ? (data.feedbacks as Record<string, AutosaveFeedback>)
                : {};
            const itemErrors = Array.isArray(data?.errors) ? data.errors : [];
            if (itemErrors.length > 0 && itemErrors[0]?.error) {
              setSaveError(itemErrors[0].error);
            } else {
              setSaveError("");
            }

            if (data?.latestAnswers && typeof data.latestAnswers === "object") {
              applyLatestServerAnswers(data.latestAnswers);
            }

            for (const item of entries) {
              if (conflictIds.has(item.questionId)) continue;
              const wasLocked = lockedIds.has(item.questionId);
              if (!savedIds.has(item.questionId) && !wasLocked) continue;

              const fb = feedbacksMap[item.questionId] ?? null;
              if (wasLocked && fb) {
                pendingBatchRef.current.delete(item.questionId);
                clearOfflinePending(item.questionId);
                lastSavedSnapshotRef.current[item.questionId] = {
                  ...(lastSavedSnapshotRef.current[item.questionId] || {}),
                  locked: true,
                };
                setQuestions((prev) =>
                  prev.map((q) =>
                    q.id === item.questionId ? { ...q, feedback: fb } : q
                  )
                );
                continue;
              }

              const latestRev = latestRevisionByQRef.current[item.questionId];
              if (latestRev === sentRevisions.get(item.questionId)) {
                pendingBatchRef.current.delete(item.questionId);
                clearOfflinePending(item.questionId);
                lastSavedSnapshotRef.current[item.questionId] = {
                  ...(item.choiceId !== undefined ? { choiceId: item.choiceId } : {}),
                  ...(item.textAnswer !== undefined
                    ? { textAnswer: item.textAnswer }
                    : {}),
                  ...(item.matchingAnswers !== undefined
                    ? {
                        matchingAnswers: canonicalizeMatchingMap(
                          item.matchingAnswers
                        ),
                      }
                    : {}),
                  locked: Boolean(fb),
                  updatedAtMs: item.clientUpdatedAt,
                };
                broadcastCrossTab({
                  type: "ANSWER_SAVED",
                  attemptId: initialAttempt.id,
                  tabId: tabIdRef.current,
                  questionId: item.questionId,
                  questionType: item.questionType,
                  ...(item.choiceId !== undefined ? { choiceId: item.choiceId } : {}),
                  ...(item.textAnswer !== undefined
                    ? { textAnswer: item.textAnswer }
                    : {}),
                  ...(item.matchingAnswers !== undefined
                    ? {
                        matchingAnswers: canonicalizeMatchingMap(
                          item.matchingAnswers
                        ),
                      }
                    : {}),
                  ...(fb ? { feedback: fb } : {}),
                  savedAtMs: item.clientUpdatedAt,
                });
              }
            }

            if (typeof data?.serverRemainingSeconds === "number") {
              setRemainingSeconds((prev) =>
                Math.abs(prev - data.serverRemainingSeconds) >= 2
                  ? data.serverRemainingSeconds
                  : prev
              );
            }

            if (itemErrors.length > 0) {
              setSaveStatus("unsaved");
            } else if (pendingBatchRef.current.size > 0) {
              setSaveStatus("saving");
            } else {
              setSaveStatus("saved");
            }

            return itemErrors.length === 0;
          } catch {
            setSaveStatus("unsaved");
            setSaveError(
              "Chưa lưu được do mất kết nối mạng: đáp án đã giữ tạm trên máy và sẽ tự đồng bộ lại."
            );
            if (!options?.keepalive) {
              scheduleRetryAfterFailure(null);
            }
            return false;
          } finally {
            if (!options?.silent) {
              setSavingQuestionId(null);
            }
          }
        })();

        batchInFlightPromiseRef.current = task;
        const ok = await task;
        if (batchInFlightPromiseRef.current === task) {
          batchInFlightPromiseRef.current = null;
        }

        if (!ok || options?.keepalive) {
          return ok;
        }
      }

      return true;
    },
    [
      applyLatestServerAnswers,
      broadcastCrossTab,
      buildTabSwitchEventsPayload,
      clearConfirmedTabEvents,
      clearOfflinePending,
      flushOfflineStorageNow,
      initialAttempt.id,
      router,
      stopAllAutosave,
    ]
  );

  useEffect(() => {
    flushPendingBatchRef.current = flushPendingBatch;
  }, [flushPendingBatch]);

  const enqueueAnswerChange = useCallback(
    (
      questionId: string,
      questionType: QuestionKind,
      patch: {
        choiceId?: string;
        textAnswer?: string;
        matchingAnswers?: Record<string, string>;
        lockPractice?: boolean;
        isDraft?: boolean;
      }
    ) => {
      if (attemptFinishedRef.current) return;

      const baseline = lastSavedSnapshotRef.current[questionId];
      if (baseline?.locked) {
        pendingBatchRef.current.delete(questionId);
        clearOfflinePending(questionId);
        return;
      }

      const candidate: AnswerSnapshot =
        questionType === "ESSAY"
          ? {
              textAnswer: patch.textAnswer ?? "",
              locked: Boolean(patch.lockPractice),
            }
          : questionType === "MATCHING"
          ? {
              matchingAnswers: canonicalizeMatchingMap(patch.matchingAnswers),
              locked: Boolean(patch.lockPractice),
            }
          : {
              choiceId: patch.choiceId ?? null,
              locked: Boolean(patch.lockPractice),
            };

      if (!hasAnswerChanged(questionType, candidate, baseline)) {
        pendingBatchRef.current.delete(questionId);
        clearOfflinePending(questionId);
        if (pendingBatchRef.current.size === 0) {
          batchFirstDirtyAtRef.current = null;
          if (batchTimerRef.current !== null) {
            window.clearTimeout(batchTimerRef.current);
            batchTimerRef.current = null;
          }
          if (!batchInFlightPromiseRef.current) {
            setSaveStatus((prev) => (prev === "idle" ? "idle" : "saved"));
            setSaveError("");
          }
        }
        return;
      }

      flushQuestionTiming(questionId);
      const timeSpentSeconds = spentSecondsMapRef.current[questionId] ?? 0;
      const clientUpdatedAt = getServerNowMs();
      const nextRev = ++batchRevisionRef.current;
      latestRevisionByQRef.current[questionId] = nextRev;

      const prevQueued = pendingBatchRef.current.get(questionId);
      const effectiveLockPractice = Boolean(
        patch.lockPractice || prevQueued?.lockPractice
      );
      pendingBatchRef.current.set(questionId, {
        ...(prevQueued || {}),
        questionId,
        questionType,
        revision: nextRev,
        clientUpdatedAt,
        ...patch,
        ...(patch.matchingAnswers !== undefined
          ? { matchingAnswers: canonicalizeMatchingMap(patch.matchingAnswers) }
          : {}),
        ...(effectiveLockPractice
          ? { lockPractice: true, isDraft: false }
          : {}),
        timeSpentSeconds,
      });

      saveOfflinePending(
        questionId,
        {
          ...(patch.choiceId !== undefined ? { choiceId: patch.choiceId } : {}),
          ...(patch.textAnswer !== undefined
            ? { textAnswer: patch.textAnswer }
            : {}),
          ...(patch.matchingAnswers !== undefined
            ? { matchingAnswers: canonicalizeMatchingMap(patch.matchingAnswers) }
            : {}),
          ...(effectiveLockPractice ? { lockPractice: true } : {}),
          timeSpentSeconds,
        },
        // Khóa đáp án hoặc chọn trắc nghiệm lưu localStorage ngay; gõ Tự luận debounce 400ms để không lag phím
        questionType !== "ESSAY" || effectiveLockPractice
      );

      const now = Date.now();
      if (batchFirstDirtyAtRef.current === null) {
        batchFirstDirtyAtRef.current = now;
      }

      if (now < retryAfterUntilRef.current) {
        setSaveStatus("unsaved");
        if (retryTimerRef.current === null) {
          const waitMs = Math.max(200, retryAfterUntilRef.current - now);
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (!attemptFinishedRef.current && pendingBatchRef.current.size > 0) {
              void flushPendingBatch({ silent: true });
            }
          }, waitMs);
        }
        return;
      }

      setSaveStatus("saving");
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }

      // Gom đủ ANSWER_BATCH_MAX_ITEMS câu mới thì gửi luôn 1 lượt, tránh dồn hàng đợi quá lớn
      if (pendingBatchRef.current.size >= ANSWER_BATCH_MAX_ITEMS) {
        void flushPendingBatch({ silent: true });
        return;
      }

      const elapsedSinceFirst = now - batchFirstDirtyAtRef.current;
      const remainingMaxWait = Math.max(
        0,
        ANSWER_BATCH_MAX_WAIT_MS - elapsedSinceFirst
      );
      const delayMs = Math.min(ANSWER_BATCH_DEBOUNCE_MS, remainingMaxWait);
      batchTimerRef.current = window.setTimeout(() => {
        batchTimerRef.current = null;
        void flushPendingBatch({ silent: false });
      }, delayMs);
    },
    [
      clearOfflinePending,
      flushPendingBatch,
      flushQuestionTiming,
      getServerNowMs,
      saveOfflinePending,
    ]
  );

  const persistAnswerPayload = useCallback(
    async (
      questionId: string,
      questionType: QuestionKind,
      payload: Record<string, unknown>,
      options?: { silent?: boolean }
    ) => {
      if (attemptFinishedRef.current) return null;

      if (!options?.silent) {
        setSaveError("");
        setSavingQuestionId(questionId);
      }
      setSaveStatus("saving");
      flushQuestionTiming(questionId);
      const timeSpentSeconds = spentSecondsMapRef.current[questionId] ?? 0;
      const clientUpdatedAt = getServerNowMs();
      const nextRev = ++batchRevisionRef.current;
      latestRevisionByQRef.current[questionId] = nextRev;

      pendingBatchRef.current.delete(questionId);

      saveOfflinePending(questionId, {
        ...(payload as {
          choiceId?: string;
          textAnswer?: string;
          matchingAnswers?: Record<string, string>;
        }),
        timeSpentSeconds,
      });

      const tabEventsPayload = buildTabSwitchEventsPayload(false);
      const sentTabSnapshots = new Map<string, string>(
        tabEventsPayload.map((ev) => [
          ev.id || ev.leftAt,
          `${ev.returnedAt ?? "OPEN"}|${ev.reason ?? ""}`,
        ])
      );

      try {
        const res = await fetch(
          `/api/student/attempts/${initialAttempt.id}/answer`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              questionId,
              timeSpentSeconds,
              clientUpdatedAt,
              ...payload,
              ...(tabEventsPayload.length > 0
                ? { tabSwitchEvents: tabEventsPayload }
                : {}),
            }),
          }
        );

        if (isFirewallChallengeResponse(res)) {
          setFirewallChallengeBlocked(true);
          setSaveStatus("unsaved");
          setSaveError(
            "Hệ thống đang bật lớp kiểm tra bảo mật chống tấn công. Đáp án của bạn đã được lưu tạm trên máy — vui lòng bấm Tải lại trang 1 lần để xác nhận trình duyệt rồi tiếp tục làm bài."
          );
          return null;
        }

        const data = await res.json().catch(() => ({}));

        if (res.status === 409 && (data.expired || data.finished)) {
          stopAllAutosave(data.expired ? "expired" : "submitted", true);
          window.dispatchEvent(new Event("fbu-attempt-submitted"));
          router.replace(`/student/attempts/${initialAttempt.id}/result`);
          return null;
        }

        if (data?.alreadyLocked) {
          clearOfflinePending(questionId);
          lastSavedSnapshotRef.current[questionId] = {
            ...(lastSavedSnapshotRef.current[questionId] || {}),
            locked: true,
          };
          setSaveStatus(pendingBatchRef.current.size > 0 ? "saving" : "saved");
          return data;
        }

        if (isRetryableSaveStatus(res.status)) {
          const delayMs = computeRetryDelayMs({
            attempt: retryAttemptRef.current,
            retryAfterHeader: res.headers.get("Retry-After"),
          });
          retryAttemptRef.current += 1;
          retryAfterUntilRef.current = Date.now() + delayMs;
          // Đưa lại vào hàng đợi batch để tự động thử lại sau backoff
          pendingBatchRef.current.set(questionId, {
            questionId,
            questionType,
            revision: nextRev,
            clientUpdatedAt,
            timeSpentSeconds,
            ...(typeof payload.choiceId === "string" ? { choiceId: payload.choiceId } : {}),
            ...(typeof payload.textAnswer === "string" ? { textAnswer: payload.textAnswer } : {}),
            ...(payload.matchingAnswers
              ? {
                  matchingAnswers: canonicalizeMatchingMap(
                    payload.matchingAnswers as Record<string, string>
                  ),
                }
              : {}),
            ...(payload.lockPractice ? { lockPractice: true } : {}),
          });
          if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (!attemptFinishedRef.current && pendingBatchRef.current.size > 0) {
              void flushPendingBatchRef.current?.({ silent: true });
            }
          }, delayMs);
          setSaveStatus("unsaved");
          setSaveError(
            res.status === 429
              ? "Máy chủ đang bận tạm thời: đáp án đã giữ tạm trên máy, hệ thống sẽ tự thử lại sau ít giây."
              : data.error || "Chưa lưu được đáp án. Đã giữ tạm trên máy và sẽ tự thử lại."
          );
          return null;
        }

        if (!res.ok) {
          setSaveStatus("unsaved");
          setSaveError(data.error || "Không thể lưu đáp án.");
          return null;
        }

        retryAttemptRef.current = 0;
        retryAfterUntilRef.current = 0;
        setFirewallChallengeBlocked(false);

        if (sentTabSnapshots.size > 0 && data?.tabEventsSaved === true) {
          clearConfirmedTabEvents(sentTabSnapshots);
        }

        if (data?.latestAnswers && typeof data.latestAnswers === "object") {
          applyLatestServerAnswers(data.latestAnswers);
        } else if (latestRevisionByQRef.current[questionId] === nextRev) {
          const savedSnap: AnswerSnapshot = {
            ...(questionType === "ESSAY"
              ? { textAnswer: typeof payload.textAnswer === "string" ? payload.textAnswer : "" }
              : questionType === "MATCHING"
              ? {
                  matchingAnswers: canonicalizeMatchingMap(
                    payload.matchingAnswers as Record<string, string> | undefined
                  ),
                }
              : {
                  choiceId:
                    typeof payload.choiceId === "string"
                      ? payload.choiceId
                      : null,
                }),
            locked: Boolean(data?.feedback),
            updatedAtMs: clientUpdatedAt,
          };
          lastSavedSnapshotRef.current[questionId] = savedSnap;
          clearOfflinePending(questionId);
          broadcastCrossTab({
            type: "ANSWER_SAVED",
            attemptId: initialAttempt.id,
            tabId: tabIdRef.current,
            questionId,
            questionType,
            choiceId: savedSnap.choiceId,
            textAnswer: savedSnap.textAnswer,
            matchingAnswers: savedSnap.matchingAnswers,
            feedback: data?.feedback ?? null,
            savedAtMs: clientUpdatedAt,
          });
        }

        if (typeof data?.serverRemainingSeconds === "number") {
          setRemainingSeconds((prev) =>
            Math.abs(prev - data.serverRemainingSeconds) >= 2
              ? data.serverRemainingSeconds
              : prev
          );
        }

        setSaveStatus(pendingBatchRef.current.size > 0 ? "saving" : "saved");
        return data;
      } catch {
        const delayMs = computeRetryDelayMs({
          attempt: retryAttemptRef.current,
        });
        retryAttemptRef.current += 1;
        retryAfterUntilRef.current = Date.now() + delayMs;
        pendingBatchRef.current.set(questionId, {
          questionId,
          questionType,
          revision: nextRev,
          clientUpdatedAt,
          timeSpentSeconds,
          ...(typeof payload.choiceId === "string" ? { choiceId: payload.choiceId } : {}),
          ...(typeof payload.textAnswer === "string" ? { textAnswer: payload.textAnswer } : {}),
          ...(payload.matchingAnswers
            ? {
                matchingAnswers: canonicalizeMatchingMap(
                  payload.matchingAnswers as Record<string, string>
                ),
              }
            : {}),
          ...(payload.lockPractice ? { lockPractice: true } : {}),
        });
        if (retryTimerRef.current !== null) {
          window.clearTimeout(retryTimerRef.current);
        }
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          if (!attemptFinishedRef.current && pendingBatchRef.current.size > 0) {
            void flushPendingBatchRef.current?.({ silent: true });
          }
        }, delayMs);
        setSaveStatus("unsaved");
        setSaveError(
          "Chưa lưu được do mất kết nối mạng: đáp án đã được giữ tạm trên máy và sẽ tự đồng bộ lại."
        );
        return null;
      } finally {
        if (!options?.silent) {
          setSavingQuestionId(null);
        }
      }
    },
    [
      applyLatestServerAnswers,
      broadcastCrossTab,
      buildTabSwitchEventsPayload,
      clearConfirmedTabEvents,
      clearOfflinePending,
      flushQuestionTiming,
      getServerNowMs,
      initialAttempt.id,
      router,
      saveOfflinePending,
      stopAllAutosave,
    ]
  );

  const buildPendingAnswersPayload = useCallback(() => {
    flushOfflineStorageNow();
    const byQ = new Map<
      string,
      {
        questionId: string;
        choiceId?: string;
        textAnswer?: string;
        matchingAnswers?: Record<string, string>;
        lockPractice?: boolean;
        isDraft?: boolean;
        timeSpentSeconds: number;
        clientUpdatedAt: number;
      }
    >();

    const nowServerMs = getServerNowMs();

    for (const [qId, item] of pendingBatchRef.current.entries()) {
      const baseline = lastSavedSnapshotRef.current[qId];
      if (baseline?.locked) continue;
      byQ.set(qId, {
        questionId: qId,
        timeSpentSeconds: spentSecondsMapRef.current[qId] ?? item.timeSpentSeconds,
        clientUpdatedAt: item.clientUpdatedAt,
        ...(item.choiceId ? { choiceId: item.choiceId } : {}),
        ...(item.textAnswer !== undefined ? { textAnswer: item.textAnswer } : {}),
        ...(item.matchingAnswers
          ? { matchingAnswers: canonicalizeMatchingMap(item.matchingAnswers) }
          : {}),
        ...(item.lockPractice
          ? { lockPractice: true }
          : initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? { isDraft: true }
          : {}),
      });
    }

    const offlineMap = readOfflineMap();
    for (const q of questionsRef.current) {
      const baseline = lastSavedSnapshotRef.current[q.id];
      if (baseline?.locked || byQ.has(q.id)) continue;
      const offline = offlineMap[q.id];
      const wantsLock = Boolean(offline?.lockPractice || q.feedback);
      const candidate: AnswerSnapshot =
        q.questionType === "ESSAY"
          ? { textAnswer: offline?.textAnswer ?? q.textAnswer ?? "", locked: wantsLock }
          : q.questionType === "MATCHING"
          ? {
              matchingAnswers: canonicalizeMatchingMap(
                offline?.matchingAnswers ?? q.matchingAnswers
              ),
              locked: wantsLock,
            }
          : { choiceId: offline?.choiceId ?? q.selectedChoiceId ?? null, locked: wantsLock };

      if (!hasAnswerChanged(q.questionType, candidate, baseline)) continue;
      byQ.set(q.id, {
        questionId: q.id,
        timeSpentSeconds:
          spentSecondsMapRef.current[q.id] ?? offline?.timeSpentSeconds ?? 0,
        clientUpdatedAt: nowServerMs,
        ...(q.questionType === "ESSAY"
          ? { textAnswer: candidate.textAnswer ?? "" }
          : q.questionType === "MATCHING"
          ? { matchingAnswers: candidate.matchingAnswers ?? {} }
          : candidate.choiceId
          ? { choiceId: candidate.choiceId }
          : {}),
        ...(wantsLock
          ? { lockPractice: true }
          : initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE"
          ? { isDraft: true }
          : {}),
      });
    }

    return Array.from(byQ.values());
  }, [flushOfflineStorageNow, getServerNowMs, initialAttempt.exam.revealMode, readOfflineMap]);

  const syncPendingAnswers = useCallback(async () => {
    if (attemptFinishedRef.current) return;
    try {
      const pending = readOfflineMap();
      const entries = Object.entries(pending);
      if (entries.length === 0) {
        if (
          !attemptFinishedRef.current &&
          pendingTabEventsRef.current.size > 0
        ) {
          await flushTabSwitchEventsOnly({ keepalive: false });
        }
        return;
      }

      let addedAny = false;
      for (const [questionId, payload] of entries) {
        const q = questionsRef.current.find((item) => item.id === questionId);
        if (!q) {
          clearOfflinePending(questionId);
          continue;
        }
        const baseline = lastSavedSnapshotRef.current[questionId];
        if (baseline?.locked) {
          clearOfflinePending(questionId);
          continue;
        }
        const candidate: AnswerSnapshot =
          q.questionType === "ESSAY"
            ? { textAnswer: payload.textAnswer ?? "" }
            : q.questionType === "MATCHING"
            ? { matchingAnswers: canonicalizeMatchingMap(payload.matchingAnswers) }
            : { choiceId: payload.choiceId ?? null };

        if (!hasAnswerChanged(q.questionType, candidate, baseline)) {
          clearOfflinePending(questionId);
          continue;
        }

        if (!pendingBatchRef.current.has(questionId)) {
          const nextRev = ++batchRevisionRef.current;
          latestRevisionByQRef.current[questionId] = nextRev;
          pendingBatchRef.current.set(questionId, {
            questionId,
            questionType: q.questionType,
            revision: nextRev,
            clientUpdatedAt: getServerNowMs(),
            timeSpentSeconds:
              payload.timeSpentSeconds ??
              spentSecondsMapRef.current[questionId] ??
              0,
            ...(payload.choiceId ? { choiceId: payload.choiceId } : {}),
            ...(payload.textAnswer !== undefined
              ? { textAnswer: payload.textAnswer }
              : {}),
            ...(payload.matchingAnswers
              ? { matchingAnswers: canonicalizeMatchingMap(payload.matchingAnswers) }
              : {}),
            ...(payload.lockPractice
              ? { lockPractice: true }
              : initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE"
              ? { isDraft: true }
              : {}),
          });
          addedAny = true;
        }
        setQuestions((prev) =>
          prev.map((item) =>
            item.id === questionId
              ? {
                  ...item,
                  ...(payload.choiceId
                    ? { selectedChoiceId: payload.choiceId }
                    : {}),
                  ...(payload.textAnswer !== undefined
                    ? { textAnswer: payload.textAnswer }
                    : {}),
                  ...(payload.matchingAnswers
                    ? { matchingAnswers: payload.matchingAnswers }
                    : {}),
                }
              : item
          )
        );
      }

      if (addedAny && Date.now() >= retryAfterUntilRef.current) {
        await flushPendingBatch({ silent: true });
      } else if (
        !attemptFinishedRef.current &&
        pendingTabEventsRef.current.size > 0
      ) {
        await flushTabSwitchEventsOnly({ keepalive: false });
      }
    } catch {
      // ignore
    }
  }, [
    clearOfflinePending,
    flushPendingBatch,
    flushTabSwitchEventsOnly,
    getServerNowMs,
    initialAttempt.exam.revealMode,
    readOfflineMap,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleIncomingMessage = (msg: CrossTabAttemptMessage | null) => {
      if (
        !msg ||
        msg.attemptId !== initialAttempt.id ||
        msg.tabId === tabIdRef.current
      ) {
        return;
      }

      if (msg.type === "ATTEMPT_FINISHED") {
        stopAllAutosave(msg.reason, false);
        window.dispatchEvent(new Event("fbu-attempt-submitted"));
        router.replace(`/student/attempts/${initialAttempt.id}/result`);
        return;
      }

      if (msg.type === "ANSWER_SAVED") {
        const localSnap = lastSavedSnapshotRef.current[msg.questionId];
        const pendingItem = pendingBatchRef.current.get(msg.questionId);
        const isLock = Boolean(msg.feedback);
        if (
          !isLock &&
          !shouldAcceptRemoteAnswer(localSnap?.updatedAtMs, msg.savedAtMs)
        ) {
          return;
        }
        if (
          !isLock &&
          pendingItem &&
          msg.savedAtMs < pendingItem.clientUpdatedAt
        ) {
          return;
        }

        pendingBatchRef.current.delete(msg.questionId);
        clearOfflinePending(msg.questionId);
        lastSavedSnapshotRef.current[msg.questionId] = {
          ...(msg.choiceId !== undefined ? { choiceId: msg.choiceId } : {}),
          ...(msg.textAnswer !== undefined ? { textAnswer: msg.textAnswer } : {}),
          ...(msg.matchingAnswers !== undefined
            ? { matchingAnswers: canonicalizeMatchingMap(msg.matchingAnswers) }
            : {}),
          locked: isLock || Boolean(localSnap?.locked),
          updatedAtMs: msg.savedAtMs,
        };
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === msg.questionId
              ? {
                  ...q,
                  ...(msg.choiceId !== undefined
                    ? { selectedChoiceId: msg.choiceId }
                    : {}),
                  ...(msg.textAnswer !== undefined
                    ? { textAnswer: msg.textAnswer }
                    : {}),
                  ...(msg.matchingAnswers !== undefined
                    ? { matchingAnswers: msg.matchingAnswers }
                    : {}),
                  ...(msg.feedback ? { feedback: msg.feedback } : {}),
                }
              : q
          )
        );
        if (pendingBatchRef.current.size === 0) {
          setSaveStatus("saved");
        }
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(crossTabChannelName);
        broadcastChannelRef.current = channel;
        channel.onmessage = (ev: MessageEvent<CrossTabAttemptMessage>) => {
          handleIncomingMessage(ev.data);
        };
      } catch {
        channel = null;
      }
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== crossTabStorageKey || !ev.newValue) return;
      try {
        handleIncomingMessage(JSON.parse(ev.newValue) as CrossTabAttemptMessage);
      } catch {
        // ignore malformed signal
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("storage", onStorage);
      if (channel) {
        channel.close();
        if (broadcastChannelRef.current === channel) {
          broadcastChannelRef.current = null;
        }
      }
    };
  }, [
    clearOfflinePending,
    crossTabChannelName,
    crossTabStorageKey,
    initialAttempt.id,
    router,
    stopAllAutosave,
  ]);

  useEffect(() => {
    return () => {
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      flushOfflineStorageNow();
      // Khi chuyển trang nội bộ (SPA unmount / bấm Back), vẫn ghi nhận rời trang kèm lastQuestionId và đáp án chờ qua sendBeacon/keepalive
      if (!attemptFinishedRef.current) {
        sendLeaveBeaconRef.current?.("Thoát trang / đóng tab");
      }
    };
  }, [flushOfflineStorageNow]);

  const submitExam = useCallback(
    async (isAuto: boolean) => {
      if (submitting || attemptFinishedRef.current) return;
      const missingMatching = questionsRef.current.some((q) => {
        if (q.questionType !== "MATCHING") return false;
        const mMap = q.matchingAnswers || {};
        return (q.matchingLeftItems || []).some((item) => !mMap[item.id]?.trim());
      });
      if (!isAuto && missingMatching) {
        setConfirmOpen(true);
        return;
      }
      flushQuestionTiming();
      setSubmitting(true);
      setSaveError("");

      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      // Chờ request /answer đang bay hoàn tất (nếu có), sau đó gửi mọi đáp án chưa lưu trực tiếp trong POST /submit
      if (batchInFlightPromiseRef.current) {
        await batchInFlightPromiseRef.current;
      }
      const pendingAnswers = buildPendingAnswersPayload();
      const tabSwitchEvents = buildTabSwitchEventsPayload(true);

      try {
        const res = await fetch(
          `/api/student/attempts/${initialAttempt.id}/submit`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              autoSubmitted: isAuto,
              questionTimings: spentSecondsMapRef.current,
              ...(pendingAnswers.length > 0 ? { pendingAnswers } : {}),
              ...(tabSwitchEvents.length > 0 ? { tabSwitchEvents } : {}),
            }),
          }
        );
        if (isFirewallChallengeResponse(res)) {
          autoSubmittedRef.current = false;
          setFirewallChallengeBlocked(true);
          setSaveError(
            "Hệ thống đang bật lớp kiểm tra bảo mật chống tấn công. Bài làm đã được giữ tạm trên máy — vui lòng bấm Tải lại trang 1 lần để xác nhận trình duyệt rồi bấm Nộp bài lại."
          );
          setSubmitting(false);
          return;
        }
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (res.status === 409 && (data.expired || data.finished)) {
            stopAllAutosave(data.expired ? "expired" : "submitted", true);
            window.dispatchEvent(new Event("fbu-attempt-submitted"));
            router.replace(`/student/attempts/${initialAttempt.id}/result`);
            return;
          }
          autoSubmittedRef.current = false;
          if (isAuto && isRetryableSaveStatus(res.status)) {
            const delayMs = computeRetryDelayMs({
              attempt: autoSubmitRetryAttemptRef.current,
              retryAfterHeader: res.headers.get("Retry-After"),
            });
            autoSubmitRetryAttemptRef.current += 1;
            autoSubmitRetryAfterRef.current = Date.now() + delayMs;
          }
          setSaveStatus("unsaved");
          setSaveError(data.error || "Không thể nộp bài. Vui lòng thử lại.");
          setSubmitting(false);
          return;
        }
        autoSubmitRetryAttemptRef.current = 0;
        autoSubmitRetryAfterRef.current = 0;
        stopAllAutosave(isAuto ? "expired" : "submitted", true);
        window.dispatchEvent(new Event("fbu-attempt-submitted"));
        router.replace(`/student/attempts/${initialAttempt.id}/result`);
      } catch {
        autoSubmittedRef.current = false;
        if (isAuto) {
          const delayMs = computeRetryDelayMs({
            attempt: autoSubmitRetryAttemptRef.current,
          });
          autoSubmitRetryAttemptRef.current += 1;
          autoSubmitRetryAfterRef.current = Date.now() + delayMs;
        }
        setSaveStatus("unsaved");
        setSaveError(
          "Mất kết nối khi nộp bài. Đáp án vẫn được giữ tạm trên máy, hệ thống sẽ thử lại khi có mạng."
        );
        setSubmitting(false);
      }
    },
    [
      buildPendingAnswersPayload,
      buildTabSwitchEventsPayload,
      flushQuestionTiming,
      initialAttempt.id,
      router,
      stopAllAutosave,
      submitting,
    ]
  );

  const currentVisibleQId =
    initialAttempt.exam.displayMode === "ONE_BY_ONE"
      ? questions[currentIdx]?.id
      : questions[0]?.id;

  useEffect(() => {
    if (currentVisibleQId && !activeFocusRef.current) {
      activeFocusRef.current = {
        questionId: currentVisibleQId,
        sinceMs: Date.now(),
      };
    } else if (
      initialAttempt.exam.displayMode === "ONE_BY_ONE" &&
      currentVisibleQId
    ) {
      flushQuestionTiming(currentVisibleQId);
    }
  }, [currentVisibleQId, flushQuestionTiming, initialAttempt.exam.displayMode]);

  useEffect(() => {
    if (initialAttempt.exam.displayMode === "ONE_BY_ONE") return;
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      return;
    }

    const ratioMap = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const qId = entry.target.getAttribute("data-question-id");
          if (!qId) continue;
          if (entry.isIntersecting && entry.intersectionRatio > 0) {
            ratioMap.set(qId, entry.intersectionRatio);
          } else {
            ratioMap.delete(qId);
          }
        }
        if (ratioMap.size === 0) return;
        let bestId = "";
        let bestRatio = -1;
        for (const [id, r] of ratioMap.entries()) {
          if (r > bestRatio) {
            bestRatio = r;
            bestId = id;
          }
        }
        if (
          bestId &&
          activeFocusRef.current?.questionId !== bestId &&
          bestRatio >= 0.3
        ) {
          setActiveQuestionId(bestId);
          flushQuestionTiming(bestId);
        }
      },
      {
        rootMargin: "-15% 0px -40% 0px",
        threshold: [0.15, 0.3, 0.5, 0.75],
      }
    );

    const nodes = document.querySelectorAll("[data-question-id]");
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [
    flushQuestionTiming,
    initialAttempt.exam.displayMode,
    questions.length,
  ]);

  useEffect(() => {
    if (activeQuestionId) {
      activeQuestionIdRef.current = activeQuestionId;
      try {
        localStorage.setItem(lastQuestionStorageKey, activeQuestionId);
      } catch {
        // ignore
      }
    }
  }, [activeQuestionId, lastQuestionStorageKey]);

  useEffect(() => {
    if (resumeScrolledRef.current) return;
    const rId = initialAttempt.resumeQuestionId;
    if (!rId) return;
    const qIdx = initialAttempt.questions.findIndex((q) => q.id === rId);
    if (qIdx <= 0) return;
    resumeScrolledRef.current = true;
    const targetDisplayNum = initialAttempt.questions[qIdx].displayNumber;
    const timer = window.setTimeout(() => {
      if (initialAttempt.exam.displayMode !== "ONE_BY_ONE") {
        const node = document.querySelector<HTMLElement>(
          `[data-question-id="${rId}"]`
        );
        if (node) {
          glideWindowToElement(node, motionCtlRef.current, true);
          setPulseQuestionId(rId);
          window.setTimeout(() => {
            setPulseQuestionId((cur) => (cur === rId ? null : cur));
          }, 2200);
        }
      }
      showToast(
        `Đã khôi phục tại câu ${targetDisplayNum} (thời gian còn lại tính tiếp theo máy chủ).`,
        "ok",
        "Tiếp tục làm bài đang dở"
      );
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      const savedRaw =
        localStorage.getItem(tabSwitchStorageKey) ||
        sessionStorage.getItem(tabSwitchStorageKey);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as unknown;
        if (Array.isArray(parsed)) {
          const nowMs = getServerNowMs();
          let updatedAny = false;
          for (const item of parsed) {
            if (
              item &&
              typeof item === "object" &&
              typeof (item as IncomingTabSwitchEvent).leftAt === "string"
            ) {
              const ev = item as IncomingTabSwitchEvent;
              const key = ev.id || ev.leftAt;
              if (!pendingTabEventsRef.current.has(key)) {
                const leftMs = Date.parse(ev.leftAt);
                if (!ev.returnedAt && Number.isFinite(leftMs)) {
                  const safeLeftMs = Math.min(leftMs, nowMs);
                  const durationSeconds = Math.max(
                    0,
                    Math.round((nowMs - safeLeftMs) / 1000)
                  );
                  pendingTabEventsRef.current.set(key, {
                    ...ev,
                    leftAt: new Date(safeLeftMs).toISOString(),
                    returnedAt: new Date(nowMs).toISOString(),
                    durationSeconds,
                  });
                  updatedAny = true;
                } else {
                  pendingTabEventsRef.current.set(key, ev);
                }
              }
            }
          }
          if (updatedAny) {
            persistPendingTabEvents();
          }
        }
      }
    } catch {
      // ignore invalid session cache
    }
  }, [getServerNowMs, persistPendingTabEvents, tabSwitchStorageKey]);

  useEffect(() => {
    const clearUnloadResetTimer = () => {
      if (unloadResetTimerRef.current !== null) {
        window.clearTimeout(unloadResetTimerRef.current);
        unloadResetTimerRef.current = null;
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        if (isUnloadingRef.current) return;
        flushQuestionTiming(undefined, true);
        // Ghi sự kiện rời tab trước khi flush keepalive để gửi gộp chung cùng request lưu đáp án (0 thêm API).
        openTabLeaveEvent("Chuyển tab / thu nhỏ trình duyệt");
        if (!attemptFinishedRef.current && pendingBatchRef.current.size > 0) {
          void flushPendingBatch({ keepalive: true, silent: true });
        }
      } else {
        isUnloadingRef.current = false;
        clearUnloadResetTimer();
        closeTabLeaveEvent();
        if (activeFocusRef.current) {
          activeFocusRef.current.sinceMs = Date.now();
        }
      }
    };
    const handleBlur = () => {
      if (isUnloadingRef.current) return;
      if (typeof document !== "undefined" && !document.hidden) {
        openTabLeaveEvent("Rời cửa sổ / chuyển ứng dụng");
      }
    };
    const handleFocus = () => {
      isUnloadingRef.current = false;
      clearUnloadResetTimer();
      if (typeof document !== "undefined" && !document.hidden) {
        closeTabLeaveEvent();
        if (activeFocusRef.current) {
          activeFocusRef.current.sinceMs = Date.now();
        }
      }
    };
    document.body.classList.add("fbu-exam-active");

    const handleDevToolsAttempt = (event: Event) => {
      const detailReason =
        event instanceof CustomEvent &&
        event.detail &&
        typeof event.detail.reason === "string"
          ? event.detail.reason
          : "Cố mở công cụ kiểm tra (F12 / xem mã nguồn)";
      recordInstantTabNoticeEvent(detailReason);
    };
    const handleDevToolsDetected = () => {
      setAntiCheatWarning(
        "Hệ thống phát hiện công cụ kiểm tra trình duyệt (DevTools) đang mở. Vui lòng đóng DevTools trong khi làm bài thi."
      );
    };
    const handleContentBlocked = (event: Event) => {
      const label =
        event instanceof CustomEvent &&
        event.detail &&
        typeof event.detail.label === "string"
          ? event.detail.label
          : PROTECTED_SHORTCUT_LABELS.SCREENSHOT_SAVE;
      setAntiCheatWarning(
        `Nội dung đề thi được bảo vệ: không được phép ${label}.`
      );
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("fbu:devtools-attempt", handleDevToolsAttempt);
    window.addEventListener("fbu:devtools-detected", handleDevToolsDetected);
    window.addEventListener("fbu:content-blocked", handleContentBlocked);
    const handleProtectedCopyShortcuts = (event: KeyboardEvent) => {
      const kind = classifyProtectedContentShortcut(event);
      if (!kind) return;
      if (
        !isPageWideProtectedShortcut(kind) &&
        isEditableContentTarget(event.target)
      ) {
        return;
      }
      event.preventDefault();
      setAntiCheatWarning(
        `Nội dung đề thi được bảo vệ: không được phép ${PROTECTED_SHORTCUT_LABELS[kind]}.`
      );
    };
    window.addEventListener("keydown", handleProtectedCopyShortcuts);
    return () => {
      document.body.classList.remove("fbu-exam-active");
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("fbu:devtools-attempt", handleDevToolsAttempt);
      window.removeEventListener("fbu:devtools-detected", handleDevToolsDetected);
      window.removeEventListener("fbu:content-blocked", handleContentBlocked);
      window.removeEventListener("keydown", handleProtectedCopyShortcuts);
    };
  }, [
    closeTabLeaveEvent,
    flushPendingBatch,
    flushQuestionTiming,
    openTabLeaveEvent,
    recordInstantTabNoticeEvent,
  ]);

  useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      void syncPendingAnswers();
    }, 0);
    const onOnline = () => {
      closeTabLeaveEvent();
      void syncPendingAnswers();
    };
    const onOffline = () => {
      openTabLeaveEvent("Mất kết nối mạng");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearTimeout(syncTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [closeTabLeaveEvent, openTabLeaveEvent, syncPendingAnswers]);

  const sendLeaveBeacon = useCallback(
    (reason: string) => {
      if (attemptFinishedRef.current || submitting) return;
      const nowMs = Date.now();
      if (nowMs - lastLeaveBeaconAtRef.current < 1500) return;
      lastLeaveBeaconAtRef.current = nowMs;

      flushQuestionTiming(undefined, true);
      const leftAtMs = getServerNowMs();
      tabEventSeqRef.current += 1;
      const leaveEventId = `leave_${leftAtMs}_${tabEventSeqRef.current}_${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const leaveIso = new Date(leftAtMs).toISOString();

      // Lưu vào localStorage để nếu mất mạng hoàn toàn thì lần quay lại vẫn đồng bộ được
      activeTabLeaveRef.current = { id: leaveEventId, leftAtMs, reason };
      pendingTabEventsRef.current.set(leaveEventId, {
        id: leaveEventId,
        leftAt: leaveIso,
        returnedAt: null,
        durationSeconds: null,
        reason,
      });
      persistPendingTabEvents();

      const pendingAnswers = buildPendingAnswersPayload();
      const tabSwitchEvents = Array.from(pendingTabEventsRef.current.values()).slice(-50);
      const lastQId = activeQuestionIdRef.current || questionsRef.current[currentIdx]?.id || null;

      const payloadObj = {
        lastQuestionId: lastQId,
        leaveReason: reason,
        leftAt: leaveIso,
        leaveEventId,
        ...(pendingAnswers.length > 0 ? { pendingAnswers } : {}),
        ...(tabSwitchEvents.length > 0 ? { tabSwitchEvents } : {}),
      };
      const bodyStr = JSON.stringify(payloadObj);
      const url = `/api/student/attempts/${initialAttempt.id}/leave`;

      if (bodyStr.length < MAX_KEEPALIVE_BODY_BYTES) {
        if (
          typeof navigator !== "undefined" &&
          typeof navigator.sendBeacon === "function"
        ) {
          const blob = new Blob([bodyStr], { type: "application/json" });
          if (navigator.sendBeacon(url, blob)) {
            return;
          }
        }
        void fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: bodyStr,
          keepalive: true,
        }).catch(() => {});
      } else {
        // Nếu bài tự luận quá dài, vẫn tách keepalive đáp án và gửi riêng mốc thoát
        void flushPendingBatch({
          keepalive: true,
          silent: true,
          forceIgnoreBackoff: true,
        });
        const slimBody = JSON.stringify({
          lastQuestionId: lastQId,
          leaveReason: reason,
          leftAt: leaveIso,
          leaveEventId,
        });
        if (
          typeof navigator !== "undefined" &&
          typeof navigator.sendBeacon === "function"
        ) {
          navigator.sendBeacon(url, new Blob([slimBody], { type: "application/json" }));
        }
      }
    },
    [
      buildPendingAnswersPayload,
      currentIdx,
      flushPendingBatch,
      flushQuestionTiming,
      getServerNowMs,
      initialAttempt.id,
      persistPendingTabEvents,
      submitting,
    ]
  );

  useEffect(() => {
    sendLeaveBeaconRef.current = sendLeaveBeacon;
  }, [sendLeaveBeacon]);

  useEffect(() => {
    const handlePageHide = () => {
      if (!autoSubmittedRef.current && !attemptFinishedRef.current) {
        sendLeaveBeacon("Thoát trang / đóng tab");
      }
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      isUnloadingRef.current = true;
      if (unloadResetTimerRef.current !== null) {
        window.clearTimeout(unloadResetTimerRef.current);
      }
      unloadResetTimerRef.current = window.setTimeout(() => {
        unloadResetTimerRef.current = null;
        if (typeof document !== "undefined" && !document.hidden) {
          isUnloadingRef.current = false;
        }
      }, 2500);
      if (!autoSubmittedRef.current && !attemptFinishedRef.current && !submitting) {
        if (pendingBatchRef.current.size > 0) {
          e.preventDefault();
          e.returnValue = "";
        }
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (unloadResetTimerRef.current !== null) {
        window.clearTimeout(unloadResetTimerRef.current);
        unloadResetTimerRef.current = null;
      }
    };
  }, [sendLeaveBeacon, submitting]);

  useEffect(() => {
    const serverOffsetMs =
      new Date(initialAttempt.serverNow).getTime() - Date.now();
    const expiresMs = new Date(initialAttempt.expiresAt).getTime();

    const timer = setInterval(() => {
      const left = Math.max(
        0,
        Math.floor((expiresMs - (Date.now() + serverOffsetMs)) / 1000)
      );
      setRemainingSeconds(left);
      const nextSnap: Record<string, number> = { ...spentSecondsMapRef.current };
      const curFocus = activeFocusRef.current;
      if (curFocus && (typeof document === "undefined" || !document.hidden)) {
        const totalMs =
          (spentMsMapRef.current[curFocus.questionId] || 0) +
          Math.max(0, Date.now() - curFocus.sinceMs);
        nextSnap[curFocus.questionId] = Math.floor(totalMs / 1000);
      }
      setQuestionSecondsMap(nextSnap);
      if (
        left <= 0 &&
        !autoSubmittedRef.current &&
        !attemptFinishedRef.current &&
        Date.now() >= autoSubmitRetryAfterRef.current
      ) {
        autoSubmittedRef.current = true;
        void submitExam(true);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [initialAttempt.expiresAt, initialAttempt.serverNow, submitExam]);

  async function handleSelectChoice(questionId: string, choiceId: string) {
    if (attemptFinishedRef.current) return;
    const targetQ = questions.find((q) => q.id === questionId);
    if (!targetQ) return;

    if (
      initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      targetQ.feedback
    ) {
      return;
    }

    if (
      initialAttempt.exam.revealMode !== "PRACTICE_IMMEDIATE" &&
      targetQ.selectedChoiceId === choiceId
    ) {
      return;
    }

    setActiveQuestionId(questionId);
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, selectedChoiceId: choiceId } : q
      )
    );

    if (initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE") {
      if (targetQ.practiceKey) {
        const pk = targetQ.practiceKey;
        const correctChoiceId = pk.correctChoiceId ?? null;
        const matchedCorrect = targetQ.choices.find(
          (c) => c.id === correctChoiceId
        );
        const isCorrect = Boolean(correctChoiceId && choiceId === correctChoiceId);
        const instantFeedback: RunnerFeedback = {
          isCorrect,
          correctChoiceId,
          correctDisplayLabel:
            matchedCorrect?.displayLabel || pk.fallbackCorrectLabel || "",
          explanation: pk.explanation || "",
        };
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === questionId
              ? { ...q, selectedChoiceId: choiceId, feedback: instantFeedback }
              : q
          )
        );
        triggerPetFeedback(isCorrect);
        // Gom nhiều câu vào 1 lần gọi /answer (server vẫn chấm lại độc lập và lưu DB)
        enqueueAnswerChange(questionId, targetQ.questionType, {
          choiceId,
          lockPractice: true,
        });
        return;
      }

      const data = await persistAnswerPayload(
        questionId,
        targetQ.questionType,
        { choiceId }
      );
      if (data) {
        if (data.feedback) {
          setQuestions((prev) =>
            prev.map((q) =>
              q.id === questionId ? { ...q, feedback: data.feedback } : q
            )
          );
          triggerPetFeedback(Boolean(data.feedback.isCorrect));
        } else {
          triggerPetFeedback(null);
        }
      }
      return;
    }

    enqueueAnswerChange(questionId, targetQ.questionType, { choiceId });
    triggerPetFeedback(null);
  }

  function handleEssayChange(questionId: string, nextValue: string) {
    if (attemptFinishedRef.current) return;
    const targetQ = questions.find((q) => q.id === questionId);
    if (
      targetQ &&
      initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      targetQ.feedback
    ) {
      return;
    }
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, textAnswer: nextValue } : q
      )
    );
    enqueueAnswerChange(questionId, "ESSAY", {
      textAnswer: nextValue,
      isDraft: true,
    });
  }

  function handleEssayBlur(questionId: string, nextValue: string) {
    if (attemptFinishedRef.current) return;
    const targetQ = questions.find((q) => q.id === questionId);
    if (
      targetQ &&
      initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      targetQ.feedback
    ) {
      return;
    }
    const baseline = lastSavedSnapshotRef.current[questionId];
    if (!hasAnswerChanged("ESSAY", { textAnswer: nextValue }, baseline)) {
      return;
    }
    const existingPending = pendingBatchRef.current.get(questionId);
    if (existingPending && existingPending.textAnswer === nextValue) {
      return;
    }
    enqueueAnswerChange(questionId, "ESSAY", {
      textAnswer: nextValue,
      isDraft: true,
    });
  }

  async function handleLockPracticeAnswer(questionId: string) {
    if (attemptFinishedRef.current) return;
    const targetQ = questions.find((q) => q.id === questionId);
    if (
      !targetQ ||
      initialAttempt.exam.revealMode !== "PRACTICE_IMMEDIATE" ||
      targetQ.feedback
    ) {
      return;
    }

    if (targetQ.practiceKey) {
      const pk = targetQ.practiceKey;
      if (targetQ.questionType === "ESSAY") {
        const textVal = targetQ.textAnswer || "";
        const isCorrect = isEssayAutoMatch(
          textVal,
          pk.sampleAnswer ?? null,
          pk.acceptableAnswers ?? []
        );
        const instantFeedback: RunnerFeedback = {
          isCorrect,
          correctChoiceId: null,
          correctDisplayLabel: pk.sampleAnswer || "Đáp án mẫu",
          explanation: pk.explanation || "",
        };
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === questionId ? { ...q, feedback: instantFeedback } : q
          )
        );
        triggerPetFeedback(isCorrect);
        enqueueAnswerChange(questionId, "ESSAY", {
          textAnswer: textVal,
          lockPractice: true,
          isDraft: false,
        });
        return;
      }

      if (targetQ.questionType === "MATCHING") {
        const pairs = pk.matchingPairs ?? [];
        const cleanedMap = canonicalizeMatchingMap(targetQ.matchingAnswers);
        if (Object.keys(cleanedMap).length < pairs.length) {
          setSaveError(
            "Vui lòng nối đủ tất cả các cặp trước khi kiểm tra & khóa đáp án Matching."
          );
          return;
        }
        const matchRes = computeMatchingRatio(cleanedMap, pairs);
        const isCorrect =
          matchRes.totalPairs > 0 && matchRes.matchedPairs === matchRes.totalPairs;
        const instantFeedback: RunnerFeedback = {
          isCorrect,
          correctChoiceId: null,
          correctDisplayLabel: `Đúng ${matchRes.matchedPairs}/${matchRes.totalPairs} cặp`,
          explanation: pk.explanation || "",
        };
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === questionId ? { ...q, feedback: instantFeedback } : q
          )
        );
        triggerPetFeedback(isCorrect);
        enqueueAnswerChange(questionId, "MATCHING", {
          matchingAnswers: cleanedMap,
          lockPractice: true,
          isDraft: false,
        });
        return;
      }
    }

    pendingBatchRef.current.delete(questionId);
    if (batchInFlightPromiseRef.current) {
      await batchInFlightPromiseRef.current;
    }

    const payload =
      targetQ.questionType === "ESSAY"
        ? { textAnswer: targetQ.textAnswer || "", lockPractice: true }
        : {
            matchingAnswers: targetQ.matchingAnswers || {},
            lockPractice: true,
          };

    const data = await persistAnswerPayload(
      questionId,
      targetQ.questionType,
      payload
    );
    if (data?.feedback) {
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId ? { ...q, feedback: data.feedback } : q
        )
      );
      triggerPetFeedback(Boolean(data.feedback.isCorrect));
    }
  }

  async function handleMatchingChange(
    questionId: string,
    leftId: string,
    pickedRight: string
  ) {
    const targetQ = questions.find((q) => q.id === questionId);
    if (!targetQ) return;
    if (
      initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE" &&
      targetQ.feedback
    ) {
      return;
    }
    const currentMap = targetQ.matchingAnswers || {};

    if (pickedRight.trim()) {
      const rightOpts = targetQ.matchingRightOptions || [];
      const pickedIdx = rightOpts.findIndex((o) => o === pickedRight);
      const pickedLetter =
        pickedIdx >= 0 ? String.fromCharCode(65 + pickedIdx) : pickedRight;
      const leftItems = targetQ.matchingLeftItems || [];
      const conflictingIdx = leftItems.findIndex(
        (item) =>
          item.id !== leftId &&
          (currentMap[item.id] || "").trim().toLowerCase() ===
            pickedRight.trim().toLowerCase()
      );
      if (conflictingIdx >= 0) {
        const msg = `Chữ ${pickedLetter} đã được chọn cho từ số ${conflictingIdx + 1}. Mỗi chữ cái chỉ được dùng một lần — không thể lưu đáp án trùng.`;
        setMatchingDupError((prev) => ({ ...prev, [questionId]: msg }));
        setSaveError(msg);
        return;
      }
    }

    setMatchingDupError((prev) => {
      if (!prev[questionId]) return prev;
      const copy = { ...prev };
      delete copy[questionId];
      return copy;
    });
    setSaveError("");

    const nextMap = { ...currentMap };
    if (pickedRight.trim()) {
      nextMap[leftId] = pickedRight;
    } else {
      delete nextMap[leftId];
    }

    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, matchingAnswers: nextMap } : q
      )
    );
    enqueueAnswerChange(questionId, "MATCHING", {
      matchingAnswers: nextMap,
      isDraft: true,
    });
  }

  const answeredCount = questions.filter(isQuestionAnswered).length;
  const unansweredCount = questions.length - answeredCount;
  const incompleteMatchingDetails = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => q.questionType === "MATCHING")
    .map(({ q, idx }) => {
      const mMap = q.matchingAnswers || {};
      const missingNums = (q.matchingLeftItems || [])
        .map((item, lIdx) => (!mMap[item.id]?.trim() ? lIdx + 1 : null))
        .filter((n): n is number => n !== null);
      return { q, idx, missingNums };
    })
    .filter((item) => item.missingNums.length > 0);
  const hasIncompleteMatching = incompleteMatchingDetails.length > 0;
  const isPractice = initialAttempt.exam.revealMode === "PRACTICE_IMMEDIATE";
  const isOneByOne = initialAttempt.exam.displayMode === "ONE_BY_ONE";
  const showSkillBar =
    courseExams.length > 0 ||
    presentTypesInAttempt.length > 1 ||
    currentAttemptUnits.length >= 2;
  const activeSkillKey: QuestionKind | null = isOneByOne
    ? questions[currentIdx]?.questionType ?? presentTypesInAttempt[0] ?? null
    : selectedSection && selectedSection !== "ALL"
    ? selectedSection
    : questions.find((q) => q.id === activeQuestionId)?.questionType ??
      presentTypesInAttempt[0] ??
      null;
  const activeUnitKey: string | null = isOneByOne
    ? selectedUnitKey ??
      questions[currentIdx]?.unitKey ??
      (courseHasDistinctUnitExams ? examTitleUnitKey : null)
    : selectedUnitKey ??
      (courseHasDistinctUnitExams ? examTitleUnitKey : null);

  useLayoutEffect(() => {
    const root = runnerRootRef.current;
    const headerShell = stickyHeaderRef.current;
    if (!root || !headerShell) return;

    const syncStickyHeight = () => {
      const h = Math.ceil(headerShell.getBoundingClientRect().height);
      if (h > 0) {
        root.style.setProperty("--fbu-runner-sticky-h", `${h}px`);
      }
    };

    syncStickyHeight();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(syncStickyHeight);
      ro.observe(headerShell);
      window.addEventListener("resize", syncStickyHeight);
      return () => {
        ro.disconnect();
        window.removeEventListener("resize", syncStickyHeight);
      };
    }
    window.addEventListener("resize", syncStickyHeight);
    return () => window.removeEventListener("resize", syncStickyHeight);
  }, [showSkillBar, currentAttemptUnits.length, activeSkillKey]);
  const activeDisplayNumber = isOneByOne
    ? questions[currentIdx]?.displayNumber ?? null
    : questions.find((q) => q.id === activeQuestionId)?.displayNumber ??
      questions[0]?.displayNumber ??
      null;

  const syncPaletteButtonVisibility = useCallback((questionId: string) => {
    const container = paletteScrollRef.current;
    const btn = paletteBtnMapRef.current[questionId];
    if (!container || !btn) return;
    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    const padding = 10;
    if (bRect.top < cRect.top + padding) {
      container.scrollBy({
        top: bRect.top - cRect.top - padding,
        behavior: "smooth",
      });
    } else if (bRect.bottom > cRect.bottom - padding) {
      container.scrollBy({
        top: bRect.bottom - cRect.bottom + padding,
        behavior: "smooth",
      });
    }
  }, []);

  useEffect(() => {
    const targetId = isOneByOne
      ? questions[currentIdx]?.id
      : activeQuestionId;
    if (targetId) {
      syncPaletteButtonVisibility(targetId);
    }
  }, [
    activeQuestionId,
    currentIdx,
    questions,
    isOneByOne,
    syncPaletteButtonVisibility,
  ]);

  const timerUrgent = remainingSeconds <= 60;
  const timerWarning = remainingSeconds > 60 && remainingSeconds <= 180;

  const sectionMetaMap = new Map(
    (initialAttempt.sections || []).map((s) => [s.type, s])
  );

  function renderMatchingBlock(q: RunnerQuestion) {
    const leftItems = q.matchingLeftItems || [];
    const rightOpts = q.matchingRightOptions || [];
    const ansMap = q.matchingAnswers || {};
    const lastLetter =
      rightOpts.length > 0 ? String.fromCharCode(64 + rightOpts.length) : "A";
    const dupMsg = matchingDupError[q.id];

    const usedByRightNorm = new Map<string, number>();
    leftItems.forEach((li, lIdx) => {
      const val = (ansMap[li.id] || "").trim().toLowerCase();
      if (val) usedByRightNorm.set(val, lIdx + 1);
    });

    return (
      <div className="mt-4 space-y-3">
        {dupMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{dupMsg}</span>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Cột trái: danh sách từ 1..N + dropdown chọn chữ A..Z */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-xs font-bold text-slate-700">
              <span>Cột trái — Từ (1–{leftItems.length})</span>
              <span className="text-[11px] font-medium text-slate-500">
                Chọn chữ A–{lastLetter} (không trùng)
              </span>
            </div>

            {leftItems.map((leftItem, idx) => {
              const selectedRight = ansMap[leftItem.id] || "";
              const selectedLetterIdx = selectedRight
                ? rightOpts.findIndex((o) => o === selectedRight)
                : -1;
              const selectedLetter =
                selectedLetterIdx >= 0
                  ? String.fromCharCode(65 + selectedLetterIdx)
                  : "";

              return (
                <div
                  key={leftItem.id}
                  className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2"
                >
                  <div className="flex items-start gap-2 min-w-0 text-sm font-medium text-slate-900">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-900">
                      {idx + 1}
                    </span>
                    <span className="pt-0.5 break-words">{leftItem.left}</span>
                  </div>

                  <AnimatedSelect
                    ariaLabel={`Chọn định nghĩa cho từ ${idx + 1}: ${leftItem.left}`}
                    size="xs"
                    disabled={isPractice && Boolean(q.feedback)}
                    value={selectedRight}
                    onChange={(val) =>
                      void handleMatchingChange(q.id, leftItem.id, val)
                    }
                    className="w-24 sm:w-32 shrink-0"
                    minMenuWidth={160}
                    align="right"
                    buttonClassName={
                      selectedLetter
                        ? "border-amber-400 bg-amber-50 text-amber-950 font-bold"
                        : "border-slate-300 bg-white text-slate-700 font-bold"
                    }
                    options={[
                      { value: "", label: "-- Chọn --" },
                      ...rightOpts.map((optText, oIdx) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        const ownerNum = usedByRightNorm.get(
                          optText.trim().toLowerCase()
                        );
                        const usedByOther =
                          ownerNum !== undefined && ownerNum !== idx + 1;
                        return {
                          value: optText,
                          label: usedByOther ? `${letter} (từ #${ownerNum})` : letter,
                        };
                      }),
                    ]}
                  />
                </div>
              );
            })}
          </div>

          {/* Cột phải: danh sách định nghĩa A..Z đã xáo trộn ngẫu nhiên */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-xs font-bold text-slate-700">
              <span>Cột phải — Định nghĩa (A–{lastLetter})</span>
              <span className="text-[11px] font-medium text-slate-500">
                Thứ tự đã xáo trộn
              </span>
            </div>

            {rightOpts.map((optText, oIdx) => {
              const letter = String.fromCharCode(65 + oIdx);
              const matchedNum = usedByRightNorm.get(
                optText.trim().toLowerCase()
              );
              return (
                <div
                  key={`def-${letter}-${oIdx}`}
                  className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    matchedNum
                      ? "border-amber-300 bg-amber-50/70 text-slate-900"
                      : "border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <div className="flex items-start gap-2 leading-relaxed">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
                      {letter}
                    </span>
                    <span className="pt-0.5">{optText}</span>
                  </div>
                  {matchedNum && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      Từ #{matchedNum}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const flushBeforeLeave = useCallback(async () => {
    flushQuestionTiming();
    if (attemptFinishedRef.current) return;

    const pendingAnswers = buildPendingAnswersPayload();
    for (const item of pendingAnswers) {
      if (!pendingBatchRef.current.has(item.questionId)) {
        const q = questionsRef.current.find((it) => it.id === item.questionId);
        if (!q) continue;
        const nextRev = ++batchRevisionRef.current;
        latestRevisionByQRef.current[item.questionId] = nextRev;
        pendingBatchRef.current.set(item.questionId, {
          ...item,
          questionType: q.questionType,
          revision: nextRev,
        });
      }
    }

    if (pendingBatchRef.current.size > 0) {
      await flushPendingBatch({
        keepalive: true,
        silent: true,
        forceIgnoreBackoff: true,
      });
    }
    autoSubmittedRef.current = true;
  }, [buildPendingAnswersPayload, flushPendingBatch, flushQuestionTiming]);

  const submitBeforeSwitch = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (hasIncompleteMatching) {
      return {
        ok: false,
        error:
          "Phần Nối cặp (Matching) còn câu chưa chọn đủ nên chưa thể nộp.",
      };
    }
    flushQuestionTiming();
    if (batchInFlightPromiseRef.current) {
      await batchInFlightPromiseRef.current;
    }
    const pendingAnswers = buildPendingAnswersPayload();
    const tabSwitchEvents = buildTabSwitchEventsPayload(true);
    autoSubmittedRef.current = true;
    try {
      const res = await fetch(
        `/api/student/attempts/${initialAttempt.id}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            autoSubmitted: false,
            questionTimings: spentSecondsMapRef.current,
            ...(pendingAnswers.length > 0 ? { pendingAnswers } : {}),
            ...(tabSwitchEvents.length > 0 ? { tabSwitchEvents } : {}),
          }),
        }
      );
      if (isFirewallChallengeResponse(res)) {
        autoSubmittedRef.current = false;
        return {
          ok: false,
          error:
            "Hệ thống đang bật kiểm tra bảo mật — vui lòng tải lại trang 1 lần rồi thử lại.",
        };
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && (data.expired || data.finished)) {
          stopAllAutosave(data.expired ? "expired" : "submitted", true);
          return { ok: true };
        }
        autoSubmittedRef.current = false;
        return {
          ok: false,
          error: data.error || "Không thể nộp bài. Vui lòng thử lại.",
        };
      }
      stopAllAutosave("submitted", true);
      return { ok: true };
    } catch {
      autoSubmittedRef.current = false;
      return {
        ok: false,
        error: "Mất kết nối khi nộp bài. Vui lòng kiểm tra mạng.",
      };
    }
  }, [
    buildPendingAnswersPayload,
    buildTabSwitchEventsPayload,
    flushQuestionTiming,
    hasIncompleteMatching,
    initialAttempt.id,
    stopAllAutosave,
  ]);

  const selectInternalSection = useCallback(
    (kind: QuestionKind) => {
      const keepUnit =
        selectedUnitKey !== null &&
        questions.some(
          (q) => q.questionType === kind && q.unitKey === selectedUnitKey
        );
      const nextUnitKey = keepUnit ? selectedUnitKey : null;
      const firstIdx = questions.findIndex(
        (q) =>
          q.questionType === kind &&
          (!nextUnitKey || q.unitKey === nextUnitKey)
      );
      if (firstIdx < 0) return;
      const firstQ = questions[firstIdx];
      setSelectedSection(kind);
      if (!keepUnit && selectedUnitKey !== null) {
        setSelectedUnitKey(null);
      }
      setActiveQuestionId(firstQ.id);
      if (isOneByOne) {
        setCurrentIdx(firstIdx);
      } else {
        flushQuestionTiming(firstQ.id);
      }
      if (typeof window !== "undefined") {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("section", kind);
        if (nextUnitKey) {
          nextUrl.searchParams.set("unit", nextUnitKey);
        } else {
          nextUrl.searchParams.delete("unit");
        }
        window.history.replaceState(null, "", nextUrl.toString());
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [flushQuestionTiming, isOneByOne, questions, selectedUnitKey]
  );

  const selectInternalUnit = useCallback(
    (unitKey: string | null) => {
      if (!unitKey) {
        setSelectedUnitKey(null);
        const targetSection =
          selectedSection && selectedSection !== "ALL" ? selectedSection : null;
        const foundIdx = targetSection
          ? questions.findIndex((q) => q.questionType === targetSection)
          : 0;
        const firstIdx = foundIdx >= 0 ? foundIdx : 0;
        const firstQ = questions[firstIdx];
        if (firstQ) {
          setActiveQuestionId(firstQ.id);
          if (isOneByOne) {
            setCurrentIdx(firstIdx);
          } else {
            flushQuestionTiming(firstQ.id);
          }
        }
        if (typeof window !== "undefined") {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete("unit");
          window.history.replaceState(null, "", nextUrl.toString());
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }

      const unitMatches = questions
        .map((q, idx) => ({ q, idx }))
        .filter(({ q }) => q.unitKey === unitKey);
      if (unitMatches.length === 0) return;

      const currentSectionMatches =
        selectedSection &&
        selectedSection !== "ALL" &&
        unitMatches.some(({ q }) => q.questionType === selectedSection);

      const nextSection: QuestionKind | "ALL" | null = currentSectionMatches
        ? selectedSection
        : selectedSection === "ALL"
        ? "ALL"
        : unitMatches[0].q.questionType;

      const targetEntry =
        nextSection && nextSection !== "ALL"
          ? unitMatches.find(({ q }) => q.questionType === nextSection) ??
            unitMatches[0]
          : unitMatches[0];

      setSelectedUnitKey(unitKey);
      if (nextSection !== selectedSection) {
        setSelectedSection(nextSection);
      }
      setActiveQuestionId(targetEntry.q.id);
      if (isOneByOne) {
        setCurrentIdx(targetEntry.idx);
      } else {
        flushQuestionTiming(targetEntry.q.id);
      }

      if (typeof window !== "undefined") {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("unit", unitKey);
        if (nextSection && nextSection !== "ALL") {
          nextUrl.searchParams.set("section", nextSection);
        }
        window.history.replaceState(null, "", nextUrl.toString());
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [flushQuestionTiming, isOneByOne, questions, selectedSection]
  );

  async function handlePremiumShuffle(
    mode: "shuffle_questions" | "shuffle_choices" | "shuffle_both" | "restore"
  ) {
    if (!premiumShuffleEnabled || shuffleBusyMode || submitting) return;
    setShuffleBusyMode(mode);
    setShuffleNotice(null);
    try {
      // Đảm bảo đáp án đang gõ dở được lưu nền trước khi đổi vị trí
      if (pendingBatchRef.current.size > 0) {
        await flushPendingBatch({ silent: true });
      }
      const res = await fetch(
        `/api/student/attempts/${initialAttempt.id}/shuffle`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        // Premium hết hạn hoặc giáo viên vừa tắt quyền tráo giữa giờ: giữ nguyên bài làm & đáp án đã chọn!
        setPremiumShuffleEnabled(false);
        const msg =
          data?.error ||
          "Không còn quyền tráo câu hỏi. Bài đang làm và các đáp án đã chọn vẫn được giữ nguyên.";
        setShuffleNotice({ type: "err", text: msg });
        showToast(msg, "warn");
        return;
      }
      if (!res.ok) {
        const msg = data?.error || "Không thể tráo câu hỏi lúc này.";
        setShuffleNotice({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }

      const nextQOrder: string[] = Array.isArray(data?.questionOrder)
        ? data.questionOrder
        : [];
      const nextChoiceOrders: Record<string, string[]> =
        data?.choiceOrders && typeof data.choiceOrders === "object"
          ? data.choiceOrders
          : {};
      const displayLabels = ["A", "B", "C", "D"];
      const prevActiveId =
        (isOneByOne ? questionsRef.current[currentIdx]?.id : activeQuestionId) ||
        questionsRef.current[0]?.id ||
        "";

      setQuestions((prev) => {
        const byId = new Map(prev.map((item) => [item.id, item]));
        const orderedIds =
          nextQOrder.length === prev.length
            ? nextQOrder
            : prev.map((item) => item.id);
        const reordered = orderedIds
          .map((qId) => byId.get(qId))
          .filter((item): item is RunnerQuestion => Boolean(item));
        const finalArr = reordered.length === prev.length ? reordered : prev;

        const mapped = finalArr.map((q, idx) => {
          const cOrder = nextChoiceOrders[q.id];
          let nextChoices = q.choices;
          if (Array.isArray(cOrder) && cOrder.length === q.choices.length) {
            const cById = new Map(q.choices.map((c) => [c.id, c]));
            const sorted = cOrder
              .map((cid) => cById.get(cid))
              .filter((c): c is RunnerChoice => Boolean(c));
            if (sorted.length === q.choices.length) {
              nextChoices = sorted.map((c, cIdx) => ({
                ...c,
                displayLabel: displayLabels[cIdx] || c.displayLabel,
              }));
            }
          }
          // Giữ nguyên selectedChoiceId, textAnswer, matchingAnswers, feedback, timeSpentSeconds đi theo đúng câu!
          let nextFeedback = q.feedback;
          if (q.feedback?.correctChoiceId && nextChoices !== q.choices) {
            const newCorrectIdx = nextChoices.findIndex(
              (c) => c.id === q.feedback!.correctChoiceId
            );
            if (newCorrectIdx >= 0) {
              nextFeedback = {
                ...q.feedback,
                correctDisplayLabel:
                  displayLabels[newCorrectIdx] || q.feedback.correctDisplayLabel,
              };
            }
          }
          return {
            ...q,
            displayNumber: idx + 1,
            choices: nextChoices,
            feedback: nextFeedback,
          };
        });

        if (isOneByOne && prevActiveId) {
          const nextIdx = mapped.findIndex((item) => item.id === prevActiveId);
          if (nextIdx >= 0) setCurrentIdx(nextIdx);
        }
        return mapped;
      });

      setShuffleQuestionsApplied(Boolean(data?.shuffleQuestionsApplied));
      setShuffleChoicesApplied(Boolean(data?.shuffleChoicesApplied));
      const okMsg =
        mode === "restore"
          ? "Đã khôi phục về thứ tự gốc — đáp án & thời gian vẫn giữ nguyên."
          : mode === "shuffle_choices"
          ? "Đã tráo ngẫu nhiên đáp án A/B/C/D (chấm theo đáp án gốc)."
          : mode === "shuffle_both"
          ? "Đã tráo ngẫu nhiên cả câu hỏi và đáp án A/B/C/D."
          : "Đã tráo ngẫu nhiên thứ tự câu hỏi — đáp án đi theo đúng câu.";
      setShuffleNotice({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const msg = "Lỗi kết nối khi tráo câu hỏi.";
      setShuffleNotice({ type: "err", text: msg });
      showToast(msg, "err");
    } finally {
      setShuffleBusyMode(null);
    }
  }

  async function handleSaveShufflePreference() {
    if (!premiumShuffleEnabled || savingShufflePref) return;
    setSavingShufflePref(true);
    setShufflePrefStatus("idle");
    try {
      const res = await fetch("/api/student/shuffle-preference", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredShuffleQuestions: prefShuffleQuestions,
          preferredShuffleChoices: prefShuffleChoices,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        setPremiumShuffleEnabled(false);
        setShufflePrefStatus("error");
        showToast(data?.error || "Bạn không còn quyền sử dụng tính năng này.", "warn");
        return;
      }
      if (!res.ok) {
        setShufflePrefStatus("error");
        showToast(data?.error || "Không thể lưu chế độ tráo yêu thích.", "err");
        return;
      }
      setShufflePrefStatus("saved");
      showToast(
        data?.message || "Đã lưu chế độ tráo yêu thích cho các lượt làm bài sau!",
        "ok"
      );
    } catch {
      setShufflePrefStatus("error");
      showToast("Lỗi kết nối khi lưu chế độ tráo yêu thích.", "err");
    } finally {
      setSavingShufflePref(false);
    }
  }

  async function handleToggleUnsure(questionId: string) {
    if (!premiumShuffleEnabled || unsureBusyId) return;
    const currentlyUnsure = unsureIds.includes(questionId);
    const nextUnsure = !currentlyUnsure;
    setUnsureIds((prev) =>
      nextUnsure
        ? Array.from(new Set([...prev, questionId]))
        : prev.filter((id) => id !== questionId)
    );
    setUnsureBusyId(questionId);
    try {
      const res = await fetch(
        `/api/student/attempts/${initialAttempt.id}/unsure`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId, unsure: nextUnsure }),
        }
      );
      if (res.status === 403) {
        setPremiumShuffleEnabled(false);
        setUnsureIds((prev) =>
          currentlyUnsure ? Array.from(new Set([...prev, questionId])) : prev.filter((id) => id !== questionId)
        );
        return;
      }
      if (!res.ok) {
        setUnsureIds((prev) =>
          currentlyUnsure ? Array.from(new Set([...prev, questionId])) : prev.filter((id) => id !== questionId)
        );
        showToast("Không thể cập nhật đánh dấu câu chưa chắc.", "err");
      }
    } catch {
      setUnsureIds((prev) =>
        currentlyUnsure ? Array.from(new Set([...prev, questionId])) : prev.filter((id) => id !== questionId)
      );
    } finally {
      setUnsureBusyId(null);
    }
  }

  function jumpToQuestion(
    q: RunnerQuestion,
    idx: number,
    options?: { shouldScroll?: boolean }
  ) {
    const needSectionSwitch =
      !isOneByOne &&
      presentTypesInAttempt.length > 1 &&
      selectedSection !== null &&
      selectedSection !== "ALL" &&
      selectedSection !== q.questionType;
    const needUnitSwitch =
      !isOneByOne &&
      selectedUnitKey !== null &&
      q.unitKey !== selectedUnitKey;

    if (needSectionSwitch) {
      setSelectedSection(q.questionType);
    }
    if (needUnitSwitch) {
      setSelectedUnitKey(q.unitKey ?? null);
    }

    setActiveQuestionId(q.id);
    setPulseQuestionId(q.id);
    const ctl = motionCtlRef.current;
    if (ctl.pulseTimer) {
      clearTimeout(ctl.pulseTimer);
    }
    ctl.pulseTimer = setTimeout(() => {
      setPulseQuestionId((prev) => (prev === q.id ? null : prev));
    }, 950);

    syncPaletteButtonVisibility(q.id);

    if (isOneByOne) {
      setSelectedSection(q.questionType);
      if (selectedUnitKey !== null) {
        setSelectedUnitKey(q.unitKey ?? null);
      }
      setCurrentIdx(idx);
      return;
    }

    flushQuestionTiming(q.id);

    if (options?.shouldScroll === false) return;

    const doScroll = () => {
      const el = document.getElementById(`exam-q-${q.displayNumber}`);
      if (el) {
        glideWindowToElement(el, ctl, showSkillBar);
      }
    };

    if (
      (needSectionSwitch || needUnitSwitch) &&
      typeof window.requestAnimationFrame === "function"
    ) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(doScroll);
      });
    } else {
      doScroll();
    }
  }

  function renderQuestionCard(
    q: RunnerQuestion,
    prevQ?: RunnerQuestion | null
  ) {
    const lockedInPractice = isPractice && Boolean(q.feedback);

    const answered = isQuestionAnswered(q);
    const isCardActive = !isOneByOne && activeQuestionId === q.id;
    const isCardPulsing = pulseQuestionId === q.id;
    const qElapsedSeconds =
      questionSecondsMap[q.id] ?? q.timeSpentSeconds ?? 0;
    const audioPlayCount = q.audioKey
      ? (audioPlayMap[`${q.audioKey}:${q.id}`] ?? audioPlayMap[q.audioKey] ?? 0)
      : 0;

    return (
      <motion.div
        key={q.id}
        id={`exam-q-${q.displayNumber}`}
        data-question-id={q.id}
        onMouseEnter={() => {
          if (!isOneByOne) flushQuestionTiming(q.id);
        }}
        onPointerDownCapture={() => {
          setActiveQuestionId(q.id);
          if (!isOneByOne) flushQuestionTiming(q.id);
        }}
        onFocusCapture={() => {
          setActiveQuestionId(q.id);
          if (!isOneByOne) flushQuestionTiming(q.id);
        }}
        animate={isCardPulsing ? { scale: [1, 1.012, 1] } : { scale: 1 }}
        transition={{ duration: 0.42, ease: "easeOut" }}
        className={`${
          showSkillBar
            ? "scroll-mt-[calc(var(--fbu-runner-sticky-h,64px)+14px)]"
            : "scroll-mt-24"
        } rounded-2xl border bg-white p-5 transition-all duration-300 sm:p-6 ${
          isCardActive
            ? "border-blue-500 ring-4 ring-blue-500/20 shadow-lg shadow-blue-900/10"
            : "border-slate-200 shadow-sm"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-lg px-2.5 py-1 text-xs font-bold text-white transition-colors duration-200 ${
                isCardActive
                  ? "bg-blue-700 ring-2 ring-blue-200 shadow-sm"
                  : "bg-slate-900"
              }`}
            >
              Câu {q.displayNumber} / {questions.length}
            </span>
            {isCardActive && (
              <motion.span
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2 }}
                className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-pulse" />
                Đang làm
              </motion.span>
            )}
            {q.questionType === "ESSAY" && q.essaySubtype && (
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-800">
                {getEssaySubtypeLabel(q.essaySubtype, {
                  content: q.content,
                  promptHint: q.essayPromptHint,
                })}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span
              title="Thời gian làm câu này"
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600"
            >
              <Clock className="h-3 w-3 text-slate-500" />
              Câu này: {formatDuration(qElapsedSeconds)}
            </span>
            {premiumShuffleEnabled && (
              <button
                type="button"
                data-testid={`unsure-btn-${q.id}`}
                disabled={unsureBusyId === q.id}
                onClick={() => void handleToggleUnsure(q.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                  unsureIds.includes(q.id)
                    ? "border-amber-400 bg-amber-100 text-amber-900"
                    : "border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                }`}
              >
                <Flag className="h-3 w-3 shrink-0" />
                <span>{unsureIds.includes(q.id) ? "Chưa chắc" : "Đánh dấu"}</span>
              </button>
            )}
            {savingQuestionId === q.id ? (
              <span className="text-xs text-slate-400">Đang lưu...</span>
            ) : answered ? (
              <span className="text-xs font-semibold text-blue-700">
                Đã hoàn thành
              </span>
            ) : (
              <span className="text-xs text-slate-400">Chưa làm</span>
            )}
          </div>
        </div>

        {q.questionType === "LISTENING" && q.audioKey && q.audioUrl && (
          <AudioListeningPlayer
            attemptId={initialAttempt.id}
            questionId={q.id}
            audioKey={q.audioKey}
            audioUrl={q.audioUrl}
            audioFileName={q.audioFileName || null}
            playCount={audioPlayCount}
            onPlayCountChange={(key, count) =>
              setAudioPlayMap((prev) => ({ ...prev, [`${key}:${q.id}`]: count }))
            }
          />
        )}

        {q.questionType === "READING" && q.readingPassage?.trim() && (() => {
          const sameAsPrev = Boolean(
            !isOneByOne &&
              prevQ &&
              prevQ.questionType === "READING" &&
              prevQ.readingPassage?.trim() === q.readingPassage?.trim()
          );
          if (sameAsPrev) {
            return (
              <details className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2 text-xs">
                <summary className="cursor-pointer font-bold text-emerald-900">
                  Xem lại đoạn văn bài đọc (nhấn để mở / đóng)
                </summary>
                <div className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line leading-relaxed text-slate-800 border-t border-emerald-200/70 pt-2">
                  {stripDocumentHeaderFooterNoise(q.readingPassage)}
                </div>
              </details>
            );
          }
          return (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                Đoạn văn bài đọc
              </div>
              <div className="max-h-80 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-slate-800">
                {stripDocumentHeaderFooterNoise(q.readingPassage)}
              </div>
            </div>
          );
        })()}

        <p className="whitespace-pre-line text-base font-medium leading-relaxed text-slate-900">
          {stripDocumentHeaderFooterNoise(q.content)}
        </p>

        {/* Ảnh minh họa câu Nghe (khi có kèm lựa chọn text hoặc tách riêng khỏi layout Picture Description compact) */}
        {q.imageUrl &&
          !(
            q.questionType === "LISTENING" &&
            q.choices.length > 0 &&
            q.choices.every((c) => !c.content.trim())
          ) && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="relative flex justify-center">
                <button
                  type="button"
                  aria-label={`Phóng to hình minh họa Câu ${q.displayNumber}`}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() =>
                    setZoomedImage({
                      url: q.imageUrl!,
                      title: `Câu ${q.displayNumber}`,
                    })
                  }
                  className="relative inline-flex cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-white select-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={q.imageUrl}
                    alt={`Hình minh họa Câu ${q.displayNumber}`}
                    draggable={false}
                    className="pointer-events-none max-h-72 w-auto object-contain select-none"
                  />
                  <span aria-hidden="true" className="absolute inset-0" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setZoomedImage({
                      url: q.imageUrl!,
                      title: `Câu ${q.displayNumber}`,
                    })
                  }
                  className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  <span>Phóng to</span>
                </button>
              </div>
            </div>
          )}

        {/* Phần Tự luận */}
        {q.questionType === "ESSAY" && (
          <div className="mt-4 space-y-2.5">
            {q.essayPromptHint && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/60 px-3.5 py-2.5 text-xs text-purple-950">
                <strong>Câu gốc / Gợi ý:</strong> {q.essayPromptHint}
              </div>
            )}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <PenLine className="h-3.5 w-3.5 text-purple-700" />
                <span>
                  {q.essaySubtype === "SENTENCE_REWRITE"
                    ? "Hoàn thành câu:"
                    : "Viết câu trả lời của bạn:"}
                </span>
              </label>
              {q.essaySubtype === "SENTENCE_REWRITE" ? (
                <SentenceRewriteInput
                  questionId={q.id}
                  chips={q.rewriteChips || []}
                  value={q.textAnswer || ""}
                  disabled={lockedInPractice}
                  onChange={(nextVal) => handleEssayChange(q.id, nextVal)}
                  onBlur={(curVal) => handleEssayBlur(q.id, curVal)}
                  placeholder="Viết lại câu hoàn chỉnh..."
                />
              ) : (
                <textarea
                  rows={3}
                  disabled={lockedInPractice}
                  value={q.textAnswer || ""}
                  onChange={(e) => handleEssayChange(q.id, e.target.value)}
                  onBlur={(e) => handleEssayBlur(q.id, e.target.value)}
                  placeholder={
                    (() => {
                      const effectiveSub = resolveEffectiveEssaySubtype(
                        q.essaySubtype,
                        {
                          content: q.content,
                          promptHint: q.essayPromptHint,
                        }
                      );
                      return effectiveSub === "VI_TO_EN" ||
                        effectiveSub === "SENTENCE_REWRITE"
                        ? "Nhập câu tiếng Anh hoàn chỉnh..."
                        : "Nhập bản dịch tiếng Việt hoàn chỉnh...";
                    })()
                  }
                  className="w-full select-text rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-100 disabled:bg-slate-100 disabled:text-slate-600"
                />
              )}
              {isPractice && !lockedInPractice && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Chế độ Ôn tập: sau khi bấm kiểm tra sẽ khóa đáp án câu này.
                  </span>
                  <button
                    type="button"
                    disabled={!(q.textAnswer || "").trim() || savingQuestionId === q.id}
                    onClick={() => void handleLockPracticeAnswer(q.id)}
                    className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                  >
                    Kiểm tra &amp; Khóa đáp án
                  </button>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-slate-500">
                {q.essaySubtype === "SENTENCE_REWRITE"
                  ? "Tự động lưu · Giáo viên sẽ kiểm tra và chốt điểm Tự luận."
                  : "Hệ thống tự động lưu khi bạn gõ. Giáo viên sẽ kiểm tra và chốt điểm Tự luận sau khi nộp bài."}
              </p>
            </div>
          </div>
        )}

        {/* Phần Matching: 2 cột tách biệt — cột trái từ đánh số + dropdown chọn A..Z, cột phải định nghĩa A..Z đã xáo trộn */}
        {q.questionType === "MATCHING" && (
          <>
            {renderMatchingBlock(q)}
            {isPractice && !lockedInPractice && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Chọn đủ toàn bộ các cặp rồi bấm kiểm tra để xem &amp; khóa đáp án.
                </span>
                <button
                  type="button"
                  disabled={
                    (q.matchingLeftItems || []).some(
                      (li) => !(q.matchingAnswers || {})[li.id]?.trim()
                    ) || savingQuestionId === q.id
                  }
                  onClick={() => void handleLockPracticeAnswer(q.id)}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  Kiểm tra &amp; Khóa đáp án
                </button>
              </div>
            )}
          </>
        )}

        {/* Phần Trắc nghiệm, Bài đọc & Phần Nghe (chọn A/B/C/D) */}
        {(q.questionType === "MULTIPLE_CHOICE" ||
          q.questionType === "READING" ||
          q.questionType === "LISTENING") &&
          (q.questionType === "LISTENING" &&
          q.imageUrl &&
          q.choices.length > 0 &&
          q.choices.every((c) => !c.content.trim()) ? (
            <div className="mt-4 grid gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-2 md:items-center">
              <div
                className={`relative flex justify-center ${
                  q.displayNumber % 2 === 1 ? "md:order-1" : "md:order-2"
                }`}
              >
                <button
                  type="button"
                  aria-label={`Phóng to hình minh họa Câu ${q.displayNumber}`}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() =>
                    setZoomedImage({
                      url: q.imageUrl!,
                      title: `Câu ${q.displayNumber}`,
                    })
                  }
                  className="relative block w-full cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-white select-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={q.imageUrl}
                    alt={`Hình minh họa Câu ${q.displayNumber}`}
                    draggable={false}
                    className="pointer-events-none max-h-64 w-full object-contain select-none"
                  />
                  <span aria-hidden="true" className="absolute inset-0" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setZoomedImage({
                      url: q.imageUrl!,
                      title: `Câu ${q.displayNumber}`,
                    })
                  }
                  className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  <span>Phóng to</span>
                </button>
              </div>

              <div
                className={`flex flex-col items-center justify-center gap-3 ${
                  q.displayNumber % 2 === 1 ? "md:order-2" : "md:order-1"
                }`}
              >
                <div className="text-xs font-semibold text-slate-500">
                  Nghe file âm thanh và chọn đáp án đúng cho tranh #{q.displayNumber}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {q.choices.map((c) => {
                    const isSelected = q.selectedChoiceId === c.id;
                    const isCorrectChoice = q.feedback?.correctChoiceId === c.id;
                    const isWrongSelected =
                      q.feedback && isSelected && !q.feedback.isCorrect;

                    let pillStyle =
                      "border-slate-300 bg-white text-slate-800 hover:border-blue-500 hover:bg-blue-50";
                    if (q.feedback) {
                      if (isCorrectChoice) {
                        pillStyle =
                          "border-emerald-600 bg-emerald-600 text-white shadow-sm";
                      } else if (isWrongSelected) {
                        pillStyle =
                          "border-red-600 bg-red-600 text-white shadow-sm";
                      } else {
                        pillStyle = "border-slate-200 bg-slate-100 text-slate-400";
                      }
                    } else if (isSelected) {
                      pillStyle =
                        "border-blue-700 bg-blue-700 text-white shadow-sm ring-2 ring-blue-500/25 scale-105";
                    }

                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={lockedInPractice}
                        onClick={() => void handleSelectChoice(q.id, c.id)}
                        className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-sm font-bold transition-all duration-150 active:scale-95 disabled:cursor-default ${pillStyle}`}
                      >
                        ({c.displayLabel})
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {q.choices.map((c) => {
                const isSelected = q.selectedChoiceId === c.id;
                const isCorrectChoice = q.feedback?.correctChoiceId === c.id;
                const isWrongSelected =
                  q.feedback && isSelected && !q.feedback.isCorrect;

                let styleClass =
                  "border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 text-slate-900";
                if (q.feedback) {
                  if (isCorrectChoice) {
                    styleClass =
                      "border-emerald-500 bg-emerald-50 text-slate-900 font-semibold";
                  } else if (isWrongSelected) {
                    styleClass =
                      "border-red-500 bg-red-50 text-slate-900 font-semibold";
                  } else {
                    styleClass = "border-slate-200 bg-slate-50 text-slate-500";
                  }
                } else if (isSelected) {
                  styleClass =
                    "border-blue-600 bg-blue-50 text-slate-900 font-semibold ring-2 ring-blue-500/20";
                }

                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={lockedInPractice}
                    onClick={() => void handleSelectChoice(q.id, c.id)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-all duration-200 active:scale-[0.99] ${styleClass} disabled:cursor-default`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-all duration-150 ${
                        q.feedback && isCorrectChoice
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : q.feedback && isWrongSelected
                          ? "border-red-600 bg-red-600 text-white"
                          : isSelected
                          ? "border-blue-700 bg-blue-700 text-white scale-105"
                          : "border-slate-300 bg-slate-100 text-slate-700"
                      }`}
                    >
                      {c.displayLabel}
                    </span>
                    <span className="flex-1 pt-0.5">
                      {stripDocumentHeaderFooterNoise(c.content) || `(${c.displayLabel})`}
                    </span>
                    {q.feedback && isCorrectChoice && (
                      <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        Đáp án đúng
                      </span>
                    )}
                    {q.feedback && isWrongSelected && (
                      <span className="shrink-0 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                        Bạn chọn
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

        {/* Phản hồi ngay lập tức ở chế độ Ôn tập (Trắc nghiệm / Nghe) */}
        <AnimatePresence initial={false}>
          {q.feedback && (
            <motion.div
              key={`feedback-${q.id}`}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className={`mt-4 rounded-xl border p-4 text-sm ${
                q.feedback.isCorrect
                  ? "border-emerald-300 bg-emerald-50 text-slate-900"
                  : "border-red-300 bg-red-50 text-slate-900"
              }`}
            >
              <div
                className={`flex items-center gap-2 font-bold ${
                  q.feedback.isCorrect ? "text-emerald-800" : "text-red-800"
                }`}
              >
                {q.feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span>Đúng</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                    <span>
                      {q.questionType === "ESSAY"
                        ? `Tham khảo đáp án mẫu: ${q.feedback.correctDisplayLabel}`
                        : q.questionType === "MATCHING"
                        ? q.feedback.correctDisplayLabel
                        : `Sai — Đáp án đúng là ${q.feedback.correctDisplayLabel}`}
                    </span>
                  </>
                )}
              </div>
              {q.feedback.explanation && (
                <p className="mt-2 text-xs leading-relaxed text-slate-900 whitespace-pre-line">
                  <strong>Giải thích:</strong>{" "}
                  {stripDocumentHeaderFooterNoise(q.feedback.explanation)}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <QuestionBugButton
          examId={initialAttempt.exam.id}
          questionId={q.id}
          attemptId={initialAttempt.id}
          questionNumber={q.displayNumber}
          studentAnswerSummary={
            q.questionType === "ESSAY"
              ? q.textAnswer || ""
              : q.questionType === "MATCHING"
              ? JSON.stringify(q.matchingAnswers || {})
              : q.choices.find((c) => c.id === q.selectedChoiceId)?.content || ""
          }
        />
      </motion.div>
    );
  }

  const blockPaste = initialAttempt.exam.blockCopyPaste !== false;
  function handleBlockedAction(
    e: React.SyntheticEvent,
    label: string,
    allowInsideEditable = false,
    onlyWhenPasteBlocked = false
  ) {
    if (onlyWhenPasteBlocked && !blockPaste) return;
    if (allowInsideEditable && isEditableContentTarget(e.target)) return;
    e.preventDefault();
    setAntiCheatWarning(
      `Nội dung đề thi được bảo vệ: không được phép ${label} hoặc mở menu chuột phải.`
    );
  }

  return (
    <div
      ref={runnerRootRef}
      onCopy={(e) => handleBlockedAction(e, "sao chép", true)}
      onCut={(e) => handleBlockedAction(e, "cắt nội dung", true)}
      onDragStart={(e) => handleBlockedAction(e, "kéo nội dung", true)}
      onPaste={(e) => handleBlockedAction(e, "dán nội dung", false, true)}
      onContextMenu={(e) => handleBlockedAction(e, "mở chuột phải", true)}
      style={{ WebkitTouchCallout: "none" }}
      className="min-h-screen flex flex-col bg-slate-50 select-none"
    >
      <div
        ref={stickyHeaderRef}
        data-testid="student-exam-sticky-header"
        className="sticky top-0 z-40 bg-white shadow-sm"
      >
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Image
                src="/images/learn-english-logo.jpg"
                alt="Learn on FBU"
                width={40}
                height={40}
                className="h-9 w-9 shrink-0 rounded-full object-cover shadow-xs ring-1 ring-slate-200"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-blue-700 whitespace-nowrap">
                  Learn on FBU
                </div>
                <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                  {initialAttempt.exam.title}
                </h1>
              </div>
            </div>

            <div className="flex max-w-full flex-wrap items-center justify-end gap-1.5 sm:gap-3">
              <ThemeModeSwitcher compact />
              {initialAttempt.dailyAttempts && (
                <span
                  data-testid="runner-daily-attempts-badge"
                  title={`Hôm nay đã dùng ${initialAttempt.dailyAttempts.usedToday}/${initialAttempt.dailyAttempts.dailyLimit} lượt (gồm lượt đang làm). Tự làm mới vào 00:00 ngày mai, không cộng dồn.`}
                  className={`inline-block whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-bold sm:px-2.5 sm:py-1.5 sm:text-xs ${
                    initialAttempt.dailyAttempts.remainingToday === 0
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : initialAttempt.dailyAttempts.remainingToday === 1
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {initialAttempt.dailyAttempts.remainingToday === 0
                    ? `Còn 0/${initialAttempt.dailyAttempts.dailyLimit} lượt hôm nay (lượt cuối)`
                    : `Còn ${initialAttempt.dailyAttempts.remainingToday}/${initialAttempt.dailyAttempts.dailyLimit} lượt hôm nay`}
                </span>
              )}
              <span className="hidden whitespace-nowrap rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 sm:inline-block">
                {answeredCount}/{questions.length} câu
              </span>
              {saveStatus !== "idle" && (
                <span
                  data-testid="exam-save-status"
                  title={
                    saveStatus === "unsaved"
                      ? "Đáp án đang được giữ tạm trên trình duyệt và sẽ tự động thử lưu lại."
                      : saveStatus === "saving"
                      ? "Đáp án đang được gom và lưu nền."
                      : "Mọi đáp án mới nhất đã được lưu an toàn."
                  }
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold sm:px-2.5 sm:py-1.5 sm:text-xs ${
                    saveStatus === "unsaved"
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : saveStatus === "saving"
                      ? "border-blue-200 bg-blue-50 text-blue-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {saveStatus === "saving" ? (
                    <>
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                      <span>Đang lưu</span>
                    </>
                  ) : saveStatus === "unsaved" ? (
                    <>
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      <span>Chưa lưu được</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span>Đã lưu</span>
                    </>
                  )}
                </span>
              )}
              <div
                className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-xs font-bold sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm transition-colors duration-200 ${
                  timerUrgent
                    ? "border-red-400 bg-red-50 text-red-700 fbu-timer-urgent"
                    : timerWarning
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-100 text-slate-900"
                }`}
              >
                <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span>{formatDuration(remainingSeconds)}</span>
              </div>

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={submitting}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60 sm:gap-1.5 sm:px-4 sm:py-2 sm:text-sm"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <Send className="h-4 w-4 shrink-0" />
                )}
                <span>{submitting ? "Đang nộp..." : "Nộp bài"}</span>
              </button>
            </div>
          </div>
        </header>
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6">
        {showSkillBar && (
          <div className="mb-4">
            <StudentPinnedSkillBar
              exams={courseExams}
              activeSkillKey={activeSkillKey}
              activeUnitKey={activeUnitKey}
              currentExamId={initialAttempt.exam.id}
              preferredExamId={initialAttempt.exam.id}
              customOrder={presentTypesInAttempt}
              currentAttemptQuestionsByType={attemptCountsByType}
              currentAttemptUnits={currentAttemptUnits}
              runnerContext={{
                currentExamId: initialAttempt.exam.id,
                currentExamTitle: initialAttempt.exam.title,
                currentSkillLabel: activeSkillKey
                  ? SKILL_NAV_META[activeSkillKey].label
                  : initialAttempt.exam.title,
                answeredCount,
                totalQuestions: questions.length,
                remainingTimeLabel: formatDuration(remainingSeconds),
                hasIncompleteMatching,
                hasSectionInAttempt: (kind) =>
                  presentTypesInAttempt.includes(kind),
                onSelectInternalSection: selectInternalSection,
                hasUnitInAttempt: (unitKey) =>
                  currentAttemptUnits.some((u) => u.unitKey === unitKey),
                onSelectInternalUnit: selectInternalUnit,
                onPauseAndLeave: flushBeforeLeave,
                onSubmitAndLeave: submitBeforeSwitch,
                onJumpToMissingMatching: () => {
                  const firstMissing = incompleteMatchingDetails[0];
                  if (firstMissing) {
                    jumpToQuestion(firstMissing.q, firstMissing.idx);
                  }
                },
              }}
            />
          </div>
        )}
        <AnimatePresence initial={false}>
          {!isOnline && (
            <motion.div
              key="offline-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mb-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900"
            >
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Đang mất kết nối mạng. Các đáp án bạn chọn được lưu tạm trên trình
                duyệt và sẽ tự động gửi lên khi có mạng trở lại.
              </span>
            </motion.div>
          )}

          {antiCheatWarning && (
            <motion.div
              key="anticheat-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-semibold text-red-900"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
                <span>{antiCheatWarning}</span>
              </div>
              {tabSwitchCount > 0 && (
                <span className="shrink-0 whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                  Chuyển tab: {tabSwitchCount} lần
                </span>
              )}
            </motion.div>
          )}

          {saveError && (
            <motion.div
              key="save-error-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                <span>{saveError}</span>
              </div>
              {firewallChallengeBlocked && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800"
                >
                  Tải lại trang (giữ bài đã lưu)
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div className="min-w-0 space-y-5">
            {/* Thanh công cụ tráo câu hỏi & đáp án — CHỈ hiển thị cho sinh viên Premium được phép */}
            {premiumShuffleEnabled && (
              <section
                data-testid="premium-shuffle-toolbar"
                aria-label="Điều khiển tráo câu hỏi dành cho Premium"
                className="fbu-premium-card rounded-2xl border border-amber-300 p-3.5 sm:p-4 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="fbu-premium-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-extrabold">
                      <Crown className="h-3 w-3 shrink-0" />
                      Premium
                    </span>
                    <span
                      data-testid="shuffle-questions-status"
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                        shuffleQuestionsApplied
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white/90 text-slate-600"
                      }`}
                    >
                      Câu hỏi: {shuffleQuestionsApplied ? "Đang tráo" : "Thứ tự gốc"}
                    </span>
                    <span
                      data-testid="shuffle-choices-status"
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                        shuffleChoicesApplied
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white/90 text-slate-600"
                      }`}
                    >
                      A/B/C/D: {shuffleChoicesApplied ? "Đang tráo" : "Thứ tự gốc"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="btn-shuffle-questions"
                      disabled={Boolean(shuffleBusyMode)}
                      onClick={() => void handlePremiumShuffle("shuffle_questions")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-amber-950 shadow-2xs transition hover:bg-amber-400 disabled:opacity-60"
                    >
                      {shuffleBusyMode === "shuffle_questions" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      ) : (
                        <Shuffle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>Tráo câu hỏi</span>
                    </button>
                    <button
                      type="button"
                      data-testid="btn-shuffle-choices"
                      disabled={Boolean(shuffleBusyMode)}
                      onClick={() => void handlePremiumShuffle("shuffle_choices")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-50 disabled:opacity-60"
                    >
                      {shuffleBusyMode === "shuffle_choices" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      ) : (
                        <Shuffle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>Tráo đáp án A/B/C/D</span>
                    </button>
                    <button
                      type="button"
                      data-testid="btn-restore-order"
                      disabled={
                        Boolean(shuffleBusyMode) ||
                        (!shuffleQuestionsApplied && !shuffleChoicesApplied)
                      }
                      onClick={() => void handlePremiumShuffle("restore")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-45"
                    >
                      {shuffleBusyMode === "restore" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>Về thứ tự gốc</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/70 pt-2 text-[11px] text-slate-700">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-amber-900">Mặc định yêu thích:</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={prefShuffleQuestions}
                        onChange={(e) => {
                          setPrefShuffleQuestions(e.target.checked);
                          setShufflePrefStatus("idle");
                        }}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      <span>Tráo câu</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={prefShuffleChoices}
                        onChange={(e) => {
                          setPrefShuffleChoices(e.target.checked);
                          setShufflePrefStatus("idle");
                        }}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      <span>Tráo A/B/C/D</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {shufflePrefStatus === "saved" && (
                      <span className="font-bold text-emerald-700">Đã lưu</span>
                    )}
                    {shufflePrefStatus === "error" && (
                      <span className="font-bold text-rose-700">Lưu thất bại</span>
                    )}
                    <button
                      type="button"
                      data-testid="btn-save-shuffle-pref"
                      disabled={savingShufflePref}
                      onClick={() => void handleSaveShufflePreference()}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                    >
                      {savingShufflePref ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Save className="h-3 w-3" />
                      )}
                      <span>Lưu chế độ tráo yêu thích</span>
                    </button>
                  </div>
                </div>

                {shuffleNotice && (
                  <p
                    role="status"
                    className={`text-[11px] font-semibold ${
                      shuffleNotice.type === "ok"
                        ? "text-emerald-800"
                        : "text-rose-700"
                    }`}
                  >
                    {shuffleNotice.text}
                  </p>
                )}
              </section>
            )}

            {!isOneByOne &&
              (presentTypesInAttempt.length > 1 ||
                currentAttemptUnits.length >= 2) && (() => {
                const activeUnitMeta = selectedUnitKey
                  ? currentAttemptUnits.find(
                      (u) => u.unitKey === selectedUnitKey
                    )
                  : null;
                const filteredVisibleCount = questions.filter((q) => {
                  const matchSec =
                    presentTypesInAttempt.length <= 1 ||
                    !selectedSection ||
                    selectedSection === "ALL" ||
                    q.questionType === selectedSection;
                  const matchUnit =
                    !selectedUnitKey || q.unitKey === selectedUnitKey;
                  return matchSec && matchUnit;
                }).length;

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-2xs">
                    <div className="font-bold text-slate-700">
                      {(selectedSection && selectedSection !== "ALL") ||
                      activeUnitMeta ? (
                        <>
                          Đang ôn:{" "}
                          {selectedSection && selectedSection !== "ALL" && (
                            <span className="text-blue-700">
                              {SKILL_NAV_META[selectedSection].label}
                            </span>
                          )}
                          {selectedSection &&
                            selectedSection !== "ALL" &&
                            activeUnitMeta &&
                            " · "}
                          {activeUnitMeta && (
                            <span className="text-indigo-700">
                              {activeUnitMeta.label}
                            </span>
                          )}{" "}
                          ({filteredVisibleCount} câu)
                        </>
                      ) : (
                        <>Đang hiện toàn bộ {questions.length} câu</>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedSection === "ALL" && !selectedUnitKey) {
                          setSelectedSection(presentTypesInAttempt[0] ?? null);
                        } else {
                          setSelectedSection("ALL");
                          setSelectedUnitKey(null);
                          if (typeof window !== "undefined") {
                            const nextUrl = new URL(window.location.href);
                            nextUrl.searchParams.delete("unit");
                            window.history.replaceState(
                              null,
                              "",
                              nextUrl.toString()
                            );
                          }
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>
                        {selectedSection === "ALL" && !selectedUnitKey
                          ? "Xem từng phần riêng"
                          : `Xem tất cả (${questions.length} câu)`}
                      </span>
                    </button>
                  </div>
                );
              })()}

            {questions
              .reduce<
                Array<{
                  q: RunnerQuestion;
                  idx: number;
                  isHiddenCard: boolean;
                  prevQ: RunnerQuestion | null;
                  nextPrevVisible: RunnerQuestion | null;
                }>
              >((acc, q, idx) => {
                const prevVisible =
                  acc.length > 0 ? acc[acc.length - 1].nextPrevVisible : null;
                const isHiddenBySection =
                  !isOneByOne &&
                  presentTypesInAttempt.length > 1 &&
                  selectedSection !== null &&
                  selectedSection !== "ALL" &&
                  q.questionType !== selectedSection;
                const isHiddenByUnit =
                  !isOneByOne &&
                  selectedUnitKey !== null &&
                  q.unitKey !== selectedUnitKey;
                const isHiddenCard =
                  (isOneByOne && idx !== currentIdx) ||
                  isHiddenBySection ||
                  isHiddenByUnit;
                const prevQ = isOneByOne ? null : prevVisible;
                const nextPrevVisible =
                  !isHiddenCard && !isOneByOne ? q : prevVisible;
                acc.push({ q, idx, isHiddenCard, prevQ, nextPrevVisible });
                return acc;
              }, [])
              .map(({ q, isHiddenCard, prevQ }) => {
                const isNewSection =
                  !prevQ || prevQ.questionType !== q.questionType;
                const secInfo = sectionMetaMap.get(q.questionType);
                const isNewEssaySub =
                  q.questionType === "ESSAY" &&
                  (!prevQ ||
                    prevQ.questionType !== "ESSAY" ||
                    getEssaySubtypeLabel(prevQ.essaySubtype, {
                      content: prevQ.content,
                      promptHint: prevQ.essayPromptHint,
                    }) !==
                      getEssaySubtypeLabel(q.essaySubtype, {
                        content: q.content,
                        promptHint: q.essayPromptHint,
                      }));

                return (
                  <motion.div
                    key={`wrap-${q.id}`}
                    aria-hidden={isHiddenCard || undefined}
                    initial={false}
                    animate={
                      !isOneByOne
                        ? undefined
                        : {
                            opacity: isHiddenCard ? 0 : 1,
                            y: isHiddenCard ? 8 : 0,
                          }
                    }
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className={isHiddenCard ? "hidden" : "space-y-3"}
                  >
                    {isNewSection && (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 ${
                          SECTION_ACCENT[q.questionType]
                        }`}
                      >
                        <div className="text-sm font-bold">
                          {secInfo?.title || SECTION_LABELS[q.questionType]}
                        </div>
                        {secInfo && (
                          <span className="rounded-full border border-slate-200/70 bg-white/80 px-2.5 py-0.5 text-xs font-bold">
                            Thang điểm phần: {secInfo.points}đ
                          </span>
                        )}
                      </div>
                    )}

                    {isNewEssaySub && q.essaySubtype && (
                      <div className="rounded-xl border border-purple-200 bg-purple-50/50 px-3.5 py-2 text-xs font-bold text-purple-900">
                        Dạng bài:{" "}
                        {getEssaySubtypeLabel(q.essaySubtype, {
                          content: q.content,
                          promptHint: q.essayPromptHint,
                        })}
                      </div>
                    )}

                    {renderQuestionCard(q, prevQ)}
                  </motion.div>
                );
              })}

            {isOneByOne && (
              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => {
                    const nextIdx = Math.max(0, currentIdx - 1);
                    setCurrentIdx(nextIdx);
                    const nextQ = questions[nextIdx];
                    if (nextQ) {
                      setSelectedSection(nextQ.questionType);
                      if (selectedUnitKey !== null) {
                        setSelectedUnitKey(nextQ.unitKey ?? null);
                      }
                    }
                  }}
                  className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" />
                  <span>Câu trước</span>
                </button>
                <button
                  type="button"
                  disabled={currentIdx >= questions.length - 1}
                  onClick={() => {
                    const nextIdx = Math.min(questions.length - 1, currentIdx + 1);
                    setCurrentIdx(nextIdx);
                    const nextQ = questions[nextIdx];
                    if (nextQ) {
                      setSelectedSection(nextQ.questionType);
                      if (selectedUnitKey !== null) {
                        setSelectedUnitKey(nextQ.unitKey ?? null);
                      }
                    }
                  }}
                  className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
                >
                  <span>Câu tiếp theo</span>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            )}
          </div>

          <aside
            className={`space-y-4 lg:sticky lg:self-start ${
              showSkillBar
                ? "lg:top-[calc(var(--fbu-runner-sticky-h,64px)+14px)]"
                : "lg:top-[84px]"
            }`}
          >
            <div
              className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:flex lg:flex-col ${
                showSkillBar
                  ? "lg:max-h-[calc(100vh-var(--fbu-runner-sticky-h,64px)-28px)]"
                  : "lg:max-h-[calc(100vh-6.25rem)]"
              }`}
            >
              <div className="shrink-0 border-b border-slate-100 px-5 pt-5 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900">
                    Tiến độ làm bài
                  </div>
                  {activeDisplayNumber != null && (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                      Câu {activeDisplayNumber}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  Đã làm:{" "}
                  <strong className="text-blue-700">
                    {answeredCount}/{questions.length}
                  </strong>{" "}
                  câu
                </div>
              </div>

              <div
                ref={paletteScrollRef}
                data-testid="exam-progress-scroll"
                className="min-h-0 flex-1 overflow-y-auto pl-5 pr-3.5 py-3.5 space-y-3 fbu-palette-scroll max-h-[300px] lg:max-h-none"
              >
                {SECTION_ORDER.map((secType) => {
                  const secQs = questions
                    .map((q, idx) => ({ q, idx }))
                    .filter(({ q }) => q.questionType === secType);
                  if (secQs.length === 0) return null;
                  const meta = sectionMetaMap.get(secType);

                  return (
                    <div key={secType} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span>{meta?.title || SECTION_LABELS[secType]}</span>
                        {meta && <span>{meta.points}đ</span>}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {secQs.map(({ q, idx }) => {
                          const answered = isQuestionAnswered(q);
                          const active = isOneByOne
                            ? idx === currentIdx
                            : activeQuestionId === q.id;
                          const practiceCorrect = q.feedback?.isCorrect === true;
                          const practiceWrong = q.feedback?.isCorrect === false;

                          let btnClass =
                            "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700";
                          if (practiceCorrect) {
                            btnClass =
                              "border-emerald-500 bg-emerald-100 text-emerald-900 font-bold";
                          } else if (practiceWrong) {
                            btnClass =
                              "border-red-500 bg-red-100 text-red-900 font-bold";
                          } else if (answered) {
                            btnClass =
                              "border-blue-600 bg-blue-600 text-white font-bold shadow-sm shadow-blue-600/25";
                          } else if (active) {
                            btnClass =
                              "border-blue-500 bg-blue-100 text-blue-900 font-extrabold shadow-sm shadow-blue-500/20";
                          }

                          return (
                            <motion.button
                              key={q.id}
                              ref={(el) => {
                                paletteBtnMapRef.current[q.id] = el;
                              }}
                              type="button"
                              aria-current={active ? "true" : undefined}
                              whileHover={{ scale: 1.07 }}
                              whileTap={{ scale: 0.91 }}
                              animate={
                                pulseQuestionId === q.id
                                  ? { scale: [1, 1.12, 1] }
                                  : { scale: 1 }
                              }
                              transition={{ duration: 0.28, ease: "easeOut" }}
                              onClick={() => jumpToQuestion(q, idx)}
                              className={`relative h-8 rounded-lg border text-xs transition-colors ${btnClass}`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="exam-palette-active-ring"
                                  transition={{
                                    type: "spring",
                                    stiffness: 420,
                                    damping: 28,
                                  }}
                                  className={`pointer-events-none absolute -inset-0.5 rounded-lg border-2 ${
                                    answered || practiceCorrect || practiceWrong
                                      ? "border-amber-400 ring-2 ring-amber-400/50"
                                      : "border-blue-500 ring-2 ring-blue-400/45"
                                  }`}
                                />
                              )}
                              <span className="relative z-10">
                                {q.displayNumber}
                              </span>
                              {premiumShuffleEnabled && unsureIds.includes(q.id) && (
                                <span
                                  aria-label="Đã đánh dấu chưa chắc"
                                  className="absolute top-0.5 right-0.5 z-20 h-1.5 w-1.5 rounded-full bg-amber-500 ring-1 ring-white"
                                />
                              )}
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="shrink-0 border-t border-slate-100 px-5 pt-3 pb-5">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitting ? "Đang nộp..." : "Nộp bài ngay"}</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <AnimatePresence>
        {confirmOpen && (
          <motion.div
            key="submit-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/50 p-3 sm:p-4"
          >
            <motion.div
              ref={confirmModalRef}
              key="submit-modal-card"
              role="dialog"
              aria-modal="true"
              data-scroll-lock-surface="true"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="fbu-modal-panel w-full min-w-0 max-w-md max-h-[min(90dvh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl bg-white p-6 shadow-xl"
            >
              <h2 className="text-lg font-bold text-slate-900">
                {hasIncompleteMatching
                  ? "Chưa thể nộp bài — Phần Matching chưa hoàn thành"
                  : "Xác nhận nộp bài?"}
              </h2>
              {hasIncompleteMatching ? (
                <div className="mt-3 space-y-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
                  <div className="font-bold">
                    Bạn bắt buộc phải chọn đủ tất cả các từ ở phần Matching trước khi nộp bài:
                  </div>
                  {incompleteMatchingDetails.map((d) => (
                    <div key={d.q.id}>
                      • Câu {d.q.displayNumber} (Matching): còn thiếu{" "}
                      <strong>{d.missingNums.length}</strong> từ (số{" "}
                      <strong>{d.missingNums.join(", ")}</strong>) chưa chọn.
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  Bạn đã làm{" "}
                  <strong>
                    {answeredCount}/{questions.length}
                  </strong>{" "}
                  câu.
                  {unansweredCount > 0 && (
                    <span className="block mt-1 font-semibold text-amber-700">
                      Còn {unansweredCount} câu chưa hoàn thành.
                    </span>
                  )}
                </p>
              )}
              <div className="mt-5 flex justify-end gap-2.5">
                {hasIncompleteMatching ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOpen(false);
                      const firstMissing = incompleteMatchingDetails[0];
                      if (firstMissing) {
                        jumpToQuestion(firstMissing.q, firstMissing.idx);
                      }
                    }}
                    className="rounded-xl bg-amber-600 px-5 py-2 text-sm font-semibold text-white transition-all hover:bg-amber-700"
                  >
                    Quay lại chọn đủ Matching
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(false)}
                      className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      Làm tiếp
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setConfirmOpen(false);
                        autoSubmittedRef.current = true;
                        void submitExam(false);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>
                        {submitting ? "Đang chấm bài..." : "Xác nhận nộp"}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {zoomedImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedImage(null)}
          className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-950/75 p-3 sm:p-4"
        >
          <div
            ref={zoomedModalRef}
            data-scroll-lock-surface="true"
            onClick={(e) => e.stopPropagation()}
            className="fbu-modal-panel relative max-h-[min(90dvh,calc(100dvh-1.5rem))] max-w-4xl overflow-auto overscroll-contain rounded-2xl bg-white p-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between gap-4 px-1">
              <span className="text-xs font-bold text-slate-800">
                Hình minh họa · {zoomedImage.title}
              </span>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              onContextMenu={(e) => e.preventDefault()}
              className="relative flex justify-center select-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedImage.url}
                alt={zoomedImage.title}
                draggable={false}
                className="pointer-events-none max-h-[78vh] w-auto rounded-lg object-contain select-none"
              />
              <span aria-hidden="true" className="absolute inset-0" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
