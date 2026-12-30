"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import {
  Crown,
  EyeOff,
  RotateCcw,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import {
  getPetLocomotionProfile,
  type PetAnimationState,
} from "@/lib/pet-sprites";
import {
  computePetRigPose,
  createInitialPetMotionState,
  doesRectHitPageContent,
  findNearestClearPosition,
  getAllowedWalkBounds,
  getMobileBottomNavReservePx,
  pickSafeWaypoint,
  scanPageAvoidRects,
  stepPetMotion,
  type AvoidRect,
  type PetBehaviorPhase,
  type PetMotionBounds,
  type PetMotionState,
} from "@/lib/pet-motion";
import { shouldHidePrimaryNavbar } from "./NavbarClient";
import {
  PET_EQUIPPED_EVENT,
  PET_REACTION_EVENT,
  type PetEmotionMode,
  type PetEquippedEventDetail,
  type PetReactionEventDetail,
} from "@/lib/pet-events";
import {
  ArticulatedPetSvg,
  type ArticulatedPetSvgHandle,
} from "./ArticulatedPetSvg";
import { PetSprite } from "./PetSprite";

const STORAGE_PREFIX = "fbu_floating_pet_v1:";
const DESKTOP_SIZE = 56;
const MOBILE_SIZE = 48;
const VIEWPORT_MARGIN = 10;
const DRAG_THRESHOLD_PX = 6;
const SLEEP_AFTER_MS = 45_000;
const SULK_IDLE_MS = 120_000;
const AUTO_HIDE_SEEK_MS = 140_000;
const TOUCH_STALE_SULK_MS = 24 * 60 * 60 * 1000;
const ROAM_RESUME_AFTER_DRAG_MS = 950;

const STUDY_QUOTES = [
  "Học từng chút mỗi ngày sẽ tiến bộ rất nhanh đó!",
  "Cố lên bạn ơi, câu này mình cùng giải nhé!",
  "Đọc kỹ đề một chút là làm chuẩn ngay!",
  "Bạn đang chăm chỉ lắm rồi, giữ vững phong độ nha!",
  "Sai một câu không sao, hiểu lý do là nhớ lâu!",
  "Hít một hơi thật sâu rồi tự tin chọn đáp án nào!",
  "Mỗi lượt làm bài là một lần nâng trình tiếng Anh!",
  "Tập trung 15 phút nữa thôi, bạn làm được mà!",
  "Gặp từ mới thì ôn lại ngay kẻo quên nhé!",
  "Vượt qua bài hôm nay để bứt phá trên Bảng Phong Thần!",
];

const SULK_QUOTES = [
  "Chủ bỏ em rồi...",
  "Hứ! Lâu rồi không vuốt ve em gì cả!",
  "Làm dở bài là em dỗi đó, quay lại học tiếp đi!",
  "Đừng bỏ rơi em nha, chạm vào em dỗ đi mà...",
];

const JOY_QUOTES = [
  "Yay! Vui quá đi, nhảy múa cùng bạn nè! 💖",
  "Bạn siêu đỉnh luôn! Giữ vững chuỗi nha! ✨",
  "Tim bay phấp phới cổ vũ bạn nè! ❤️",
];

const SPARKLE_OFFSETS = [
  { top: "-8px", left: "10%", delay: "0ms" },
  { top: "-12px", left: "52%", delay: "160ms" },
  { top: "-4px", left: "88%", delay: "320ms" },
  { top: "24%", left: "-10px", delay: "220ms" },
  { top: "22%", left: "96%", delay: "420ms" },
  { top: "68%", left: "86%", delay: "100ms" },
];

const HEART_OFFSETS = [
  { top: "-10px", left: "22%", delay: "0ms" },
  { top: "-14px", left: "70%", delay: "260ms" },
  { top: "14%", left: "94%", delay: "520ms" },
];

const LANDMARK_HINTS: Array<{ keyword: string; label: string }> = [
  { keyword: "bảng phong thần", label: "Bảng Phong Thần" },
  { keyword: "bảng xếp hạng", label: "Bảng xếp hạng" },
  { keyword: "cửa hàng", label: "Cửa hàng nhân vật" },
  { keyword: "học phần", label: "danh sách Học phần" },
  { keyword: "lớp học", label: "mục Lớp học" },
  { keyword: "ôn tập", label: "khu vực Ôn tập" },
  { keyword: "tiến độ", label: "biểu đồ Tiến độ" },
];

interface PersistedPetState {
  x: number;
  y: number;
  hasCustomPos: boolean;
  hidden: boolean;
  autoRoam: boolean;
  hideAndSeekEnabled: boolean;
  foundCount: number;
  lastPetTouchAt: number;
  lastDailyJoyDate: string | null;
}

interface HidingSpot {
  x: number;
  y: number;
  locationHint: string;
}

function getVietnamDateKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function diffDaysYYYYMMDD(fromKey: string | null | undefined, toKey: string): number | null {
  if (!fromKey || !/^\d{4}-\d{2}-\d{2}$/.test(fromKey)) return null;
  const fromMs = Date.parse(`${fromKey}T00:00:00Z`);
  const toMs = Date.parse(`${toKey}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
}

function readReducedMotionFlag(): boolean {
  if (typeof window === "undefined") return false;
  const mediaReduced = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const appReduced =
    document.documentElement?.getAttribute("data-reduce-motion") === "true";
  return Boolean(mediaReduced || appReduced);
}

function getViewportMetrics(allowBottomNav = false) {
  if (typeof window === "undefined") {
    return {
      vw: 1280,
      vh: 800,
      isMobile: false,
      hasBottomNav: false,
      size: DESKTOP_SIZE,
      bottomInset: 14,
    };
  }
  const vw = Math.max(window.innerWidth || 0, 280);
  const vh = Math.max(window.innerHeight || 0, 320);
  const isMobile = vw < 640;
  const hasBottomNav = allowBottomNav && vw < 1024;
  const reserve = hasBottomNav ? getMobileBottomNavReservePx(vw, false) : 0;
  const bottomInset = reserve > 0 ? reserve + 6 : isMobile ? 12 : 12;
  return {
    vw,
    vh,
    isMobile,
    hasBottomNav,
    size: isMobile ? MOBILE_SIZE : DESKTOP_SIZE,
    bottomInset,
  };
}

function isDenseWorkbenchPath(pathname: string): boolean {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/teacher") ||
    pathname === "/notifications" ||
    pathname === "/leaderboard" ||
    pathname === "/profile" ||
    pathname.startsWith("/profile/") ||
    pathname === "/student/profile" ||
    pathname.startsWith("/student/profile/") ||
    pathname.startsWith("/account")
  );
}

function getDefaultPosition(
  size: number,
  vw: number,
  vh: number,
  isMobile: boolean,
  bottomInsetOverride?: number
) {
  const leftInset = isMobile ? 8 : 10;
  const bottomInset = bottomInsetOverride ?? (isMobile ? 10 : 12);
  return clampPosition(leftInset, vh - size - bottomInset, size, vw, vh, bottomInset);
}

function clampPosition(
  x: number,
  y: number,
  size: number,
  vw: number,
  vh: number,
  bottomInset = VIEWPORT_MARGIN
) {
  const maxX = Math.max(VIEWPORT_MARGIN, vw - size - VIEWPORT_MARGIN);
  const minBottom = Math.max(VIEWPORT_MARGIN, bottomInset);
  const maxY = Math.max(VIEWPORT_MARGIN, vh - size - minBottom);
  return {
    x: Math.round(Math.min(Math.max(VIEWPORT_MARGIN, x), maxX)),
    y: Math.round(Math.min(Math.max(VIEWPORT_MARGIN, y), maxY)),
  };
}

function clampHidingSpot(
  rawX: number,
  rawY: number,
  vw: number,
  vh: number,
  bottomReserve = 0
): { x: number; y: number } {
  const spotW = 68;
  const spotH = 56;
  const bottomClear = Math.max(96, bottomReserve + 56);
  let x = Math.round(Math.min(Math.max(12, rawX), Math.max(12, vw - spotW - 12)));
  let y = Math.round(Math.min(Math.max(88, rawY), Math.max(88, vh - spotH - bottomClear)));
  // Tránh vùng nút CSKH góc dưới bên phải và thanh thông báo trốn tìm góc dưới bên trái
  if (x > vw - 170 && y > vh - (bottomClear + 60)) {
    y = Math.max(88, vh - (bottomClear + 88));
  }
  if (x < 260 && y > vh - (bottomClear + 50)) {
    x = Math.min(vw - spotW - 16, 270);
  }
  return { x, y };
}

function pickHidingSpot(vw: number, vh: number, bottomReserve = 0): HidingSpot {
  const bottomClear = Math.max(96, bottomReserve + 56);
  if (typeof document !== "undefined") {
    const headings = Array.from(
      document.querySelectorAll<HTMLElement>("h1, h2, h3, [data-testid]")
    );
    for (const rule of LANDMARK_HINTS) {
      const hit = headings.find((el) => {
        const text = (el.textContent || "").toLowerCase();
        if (!text.includes(rule.keyword)) return false;
        const rect = el.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.top >= 76 &&
          rect.bottom <= vh - bottomClear
        );
      });
      if (hit) {
        const rect = hit.getBoundingClientRect();
        const preferRight = rect.right < vw - 86;
        const rawX = preferRight ? rect.right + 10 : Math.max(14, rect.left - 72);
        const rawY = rect.top - 6;
        const clamped = clampHidingSpot(rawX, rawY, vw, vh, bottomReserve);
        return {
          x: clamped.x,
          y: clamped.y,
          locationHint: `Em đang gần ${rule.label}`,
        };
      }
    }
  }

  const cornerOptions = [
    {
      rawX: vw - 84,
      rawY: 96,
      locationHint: "Em đang trốn ở góc trên bên phải",
    },
    {
      rawX: vw - 84,
      rawY: Math.round(vh * 0.45),
      locationHint: "Em đang nấp sát mép phải màn hình",
    },
    {
      rawX: 14,
      rawY: 96,
      locationHint: "Em đang trốn ở góc trên bên trái",
    },
  ];
  const chosen = cornerOptions[Math.floor(Math.random() * cornerOptions.length)];
  const clamped = clampHidingSpot(chosen.rawX, chosen.rawY, vw, vh, bottomReserve);
  return {
    x: clamped.x,
    y: clamped.y,
    locationHint: chosen.locationHint,
  };
}

function getDistanceHintText(distancePx: number | null): string {
  if (distancePx === null) {
    return "Chạm hoặc rê chuột quanh trang để dò khoảng cách!";
  }
  if (distancePx <= 115) return "🔥 Nóng lắm rồi! Em ngay gần đây nè!";
  if (distancePx <= 235) return "☀️ Ấm hơn rồi đó!";
  if (distancePx <= 410) return "🌤️ Hơi ấm, nhìn kỹ xung quanh xem!";
  return "❄️ Lạnh rồi, thử tìm hướng khác xem!";
}

export function GlobalFloatingPet({
  userId,
  initialPetKey,
  initialPetName,
  initialIsPremiumPet,
  isPremiumAccount,
  isPremiumUser = false,
  ownerNickname = null,
  currentStreak = 0,
  lastStudyDate = null,
  hasInProgressAttempt = false,
}: {
  userId: string | null;
  initialPetKey: string;
  initialPetName: string;
  initialIsPremiumPet: boolean;
  isPremiumAccount: boolean;
  isPremiumUser?: boolean;
  ownerNickname?: string | null;
  currentStreak?: number;
  lastStudyDate?: string | null;
  hasInProgressAttempt?: boolean;
}) {
  const pathname = usePathname() || "";
  const isAuthPage =
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    /^\/student\/resources\/[^/]+$/.test(pathname);
  const isTimedExamPage = /^\/student\/attempts\/[^/]+$/.test(pathname);
  const allowBottomNav = !shouldHidePrimaryNavbar(pathname);

  const [equippedPet, setEquippedPet] = useState<{
    petKey: string;
    petName: string;
    isPremiumPet: boolean;
  }>({
    petKey: initialPetKey,
    petName: initialPetName,
    isPremiumPet: initialIsPremiumPet,
  });

  useEffect(() => {
    setEquippedPet({
      petKey: initialPetKey,
      petName: initialPetName,
      isPremiumPet: initialIsPremiumPet,
    });
  }, [initialPetKey, initialPetName, initialIsPremiumPet]);

  useEffect(() => {
    const onEquippedChanged = (e: Event) => {
      const detail = (e as CustomEvent<PetEquippedEventDetail>).detail;
      if (!detail) return;
      setEquippedPet({
        petKey: detail.petKey || "pet_none",
        petName: detail.petName || "Thú cưng",
        isPremiumPet: Boolean(detail.isPremiumPet),
      });
    };
    window.addEventListener(PET_EQUIPPED_EVENT, onEquippedChanged);
    return () => {
      window.removeEventListener(PET_EQUIPPED_EVENT, onEquippedChanged);
    };
  }, []);

  const [mounted, setMounted] = useState(false);
  const [viewport, setViewport] = useState(() =>
    getViewportMetrics(allowBottomNav)
  );
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    const metrics = getViewportMetrics(allowBottomNav);
    return getDefaultPosition(
      metrics.size,
      metrics.vw,
      metrics.vh,
      metrics.isMobile,
      metrics.bottomInset
    );
  });
  const [hasCustomPos, setHasCustomPos] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [autoRoam, setAutoRoam] = useState(false);
  const [isOverContent, setIsOverContent] = useState(false);
  const [isGearOverContent, setIsGearOverContent] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isFormFocused, setIsFormFocused] = useState(false);
  const [isOverFocusedField, setIsOverFocusedField] = useState(false);
  const [hideAndSeekEnabled, setHideAndSeekEnabled] = useState(true);
  const [foundCount, setFoundCount] = useState(0);
  const [lastPetTouchAt, setLastPetTouchAt] = useState(() => Date.now());
  const [lastDailyJoyDate, setLastDailyJoyDate] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isRoaming, setIsRoaming] = useState(false);
  const [behaviorPhase, setBehaviorPhase] = useState<PetBehaviorPhase>("pausing");
  const [facing, setFacing] = useState<"right" | "left">("right");
  const [isResetting, setIsResetting] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ArticulatedPetSvgHandle | null>(null);
  const posRef = useRef<{ x: number; y: number }>(pos);
  posRef.current = pos;
  const roamResumeAtRef = useRef<number>(0);
  const avoidRectsRef = useRef<AvoidRect[]>([]);
  const lastAvoidScanRef = useRef<number>(0);
  const motionStateRef = useRef<PetMotionState>(
    createInitialPetMotionState(
      pos.x,
      pos.y,
      {
        vw: viewport.vw,
        vh: viewport.vh,
        size: viewport.size,
        isMobile: viewport.isMobile,
        isTimedExamPage,
        hasBottomNav: viewport.hasBottomNav,
        bottomInset: viewport.bottomInset,
      },
      getPetLocomotionProfile(equippedPet.petKey)
    )
  );

  const [mood, setMood] = useState<PetAnimationState>("idle");
  const [moodNonce, setMoodNonce] = useState(0);
  const [speech, setSpeech] = useState<string | null>(null);
  const [isAsleep, setIsAsleep] = useState(false);
  const [isSulking, setIsSulking] = useState(false);
  const [isJoyDance, setIsJoyDance] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [showHearts, setShowHearts] = useState(false);
  const [hidingSpot, setHidingSpot] = useState<HidingSpot | null>(null);
  const [pointerDistance, setPointerDistance] = useState<number | null>(null);

  const moodTimerRef = useRef<number | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const sulkTimerRef = useRef<number | null>(null);
  const hideSeekTimerRef = useRef<number | null>(null);
  const controlsTimerRef = useRef<number | null>(null);
  const celebrateTimerRef = useRef<number | null>(null);
  const heartsTimerRef = useRef<number | null>(null);
  const joyTimerRef = useRef<number | null>(null);
  const resetAnimTimerRef = useRef<number | null>(null);
  const quoteIndexRef = useRef(0);
  const sulkQuoteIndexRef = useRef(0);
  const suppressClickUntilRef = useRef(0);
  const lastMoveSampleRef = useRef(0);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    pointerId: number | null;
    pointerType: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  }>({
    active: false,
    moved: false,
    pointerId: null,
    pointerType: "mouse",
    startClientX: 0,
    startClientY: 0,
    startX: 0,
    startY: 0,
  });

  const storageKey = userId ? `${STORAGE_PREFIX}${userId}` : null;

  const stateSnapshotRef = useRef<PersistedPetState>({
    x: pos.x,
    y: pos.y,
    hasCustomPos,
    hidden,
    autoRoam,
    hideAndSeekEnabled,
    foundCount,
    lastPetTouchAt,
    lastDailyJoyDate,
  });
  stateSnapshotRef.current = {
    x: pos.x,
    y: pos.y,
    hasCustomPos,
    hidden,
    autoRoam,
    hideAndSeekEnabled,
    foundCount,
    lastPetTouchAt,
    lastDailyJoyDate,
  };

  const persistPartial = useCallback(
    (patch: Partial<PersistedPetState>) => {
      if (!storageKey || typeof window === "undefined") return;
      const merged: PersistedPetState = {
        ...stateSnapshotRef.current,
        ...patch,
      };
      stateSnapshotRef.current = merged;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(merged));
      } catch {
        // Bỏ qua nếu bộ nhớ trình duyệt bị giới hạn
      }
    },
    [storageKey]
  );

  const clearTimer = (ref: React.MutableRefObject<number | null>) => {
    if (ref.current !== null) {
      window.clearTimeout(ref.current);
      ref.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimer(moodTimerRef);
      clearTimer(speechTimerRef);
      clearTimer(sleepTimerRef);
      clearTimer(sulkTimerRef);
      clearTimer(hideSeekTimerRef);
      clearTimer(controlsTimerRef);
      clearTimer(celebrateTimerRef);
      clearTimer(heartsTimerRef);
      clearTimer(joyTimerRef);
      clearTimer(resetAnimTimerRef);
    };
  }, []);

  const showBubbleMessage = useCallback((text: string | null, durationMs = 3600) => {
    clearTimer(speechTimerRef);
    setSpeech(text);
    if (text && durationMs > 0) {
      speechTimerRef.current = window.setTimeout(() => {
        setSpeech(null);
      }, durationMs);
    }
  }, []);

  const triggerJoyBurst = useCallback(
    (message: string | null, durationMs = 3600, withCelebrate = true) => {
      clearTimer(joyTimerRef);
      clearTimer(celebrateTimerRef);
      clearTimer(heartsTimerRef);
      clearTimer(moodTimerRef);

      setIsSulking(false);
      setIsAsleep(false);
      setIsJoyDance(true);
      setShowHearts(true);
      setCelebrating(withCelebrate);
      setMood("happy");
      setMoodNonce((n) => n + 1);
      if (message) {
        showBubbleMessage(message, durationMs);
      }

      joyTimerRef.current = window.setTimeout(() => {
        setIsJoyDance(false);
        setMood("idle");
      }, durationMs);
      heartsTimerRef.current = window.setTimeout(() => {
        setShowHearts(false);
      }, durationMs);
      if (withCelebrate) {
        celebrateTimerRef.current = window.setTimeout(() => {
          setCelebrating(false);
        }, durationMs);
      }
    },
    [showBubbleMessage]
  );

  // Khôi phục vị trí, cài đặt trốn tìm và đánh giá cảm xúc ban đầu (dỗi / vui điểm danh)
  useEffect(() => {
    setMounted(true);
    const metrics = getViewportMetrics(allowBottomNav);
    setViewport(metrics);

    if (!storageKey) return;

    let restored: Partial<PersistedPetState> | null = null;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) restored = JSON.parse(raw) as Partial<PersistedPetState>;
    } catch {
      restored = null;
    }

    const nextHidden = Boolean(restored?.hidden);
    const nextHasCustom = Boolean(restored?.hasCustomPos);
    const nextAutoRoam =
      typeof restored?.autoRoam === "boolean" ? restored.autoRoam : false;
    const nextHideSeekEnabled =
      typeof restored?.hideAndSeekEnabled === "boolean"
        ? restored.hideAndSeekEnabled
        : true;
    const nextFoundCount =
      typeof restored?.foundCount === "number" && restored.foundCount >= 0
        ? Math.floor(restored.foundCount)
        : 0;
    const nextTouchAt =
      typeof restored?.lastPetTouchAt === "number" &&
      Number.isFinite(restored.lastPetTouchAt)
        ? restored.lastPetTouchAt
        : Date.now();
    const nextDailyJoyDate =
      typeof restored?.lastDailyJoyDate === "string"
        ? restored.lastDailyJoyDate
        : null;

    setHidden(nextHidden);
    setHasCustomPos(nextHasCustom);
    setAutoRoam(nextAutoRoam);
    setHideAndSeekEnabled(nextHideSeekEnabled);
    setFoundCount(nextFoundCount);
    setLastPetTouchAt(nextTouchAt);
    setLastDailyJoyDate(nextDailyJoyDate);

    let initialPos = getDefaultPosition(
      metrics.size,
      metrics.vw,
      metrics.vh,
      metrics.isMobile,
      metrics.bottomInset
    );
    if (
      nextHasCustom &&
      typeof restored?.x === "number" &&
      typeof restored?.y === "number" &&
      Number.isFinite(restored.x) &&
      Number.isFinite(restored.y)
    ) {
      initialPos = clampPosition(
        restored.x,
        restored.y,
        metrics.size,
        metrics.vw,
        metrics.vh,
        metrics.bottomInset
      );
    }
    posRef.current = initialPos;
    setPos(initialPos);
    const boundsInit: PetMotionBounds = {
      vw: metrics.vw,
      vh: metrics.vh,
      size: metrics.size,
      isMobile: metrics.isMobile,
      isTimedExamPage,
      hasBottomNav: metrics.hasBottomNav,
      bottomInset: metrics.bottomInset,
    };
    const profileInit = getPetLocomotionProfile(equippedPet.petKey);
    const freshAvoid = scanPageAvoidRects(metrics.vw, metrics.vh);
    avoidRectsRef.current = freshAvoid;
    lastAvoidScanRef.current = Date.now();
    const safeStart = nextHasCustom
      ? initialPos
      : findNearestClearPosition(
          initialPos.x,
          initialPos.y,
          boundsInit,
          profileInit.kind,
          freshAvoid
        );
    posRef.current = safeStart;
    setPos(safeStart);
    setIsOverContent(
      doesRectHitPageContent({
        x: safeStart.x,
        y: safeStart.y,
        w: metrics.size,
        h: metrics.size,
      })
    );
    motionStateRef.current = createInitialPetMotionState(
      safeStart.x,
      safeStart.y,
      boundsInit,
      profileInit
    );
    setFacing(motionStateRef.current.facing === 1 ? "right" : "left");

    // Kiểm tra trạng thái dỗi thực tế: lâu không học / bỏ dở bài / lâu chưa chạm pet
    const todayKey = getVietnamDateKey();
    const inactiveDays = diffDaysYYYYMMDD(lastStudyDate, todayKey);
    const staleStudy = inactiveDays !== null && inactiveDays >= 2;
    const staleTouch = Date.now() - nextTouchAt > TOUCH_STALE_SULK_MS;
    const abandonedExam = hasInProgressAttempt && !isTimedExamPage;

    if (!nextHidden && (staleStudy || abandonedExam || staleTouch)) {
      setIsSulking(true);
      setMood("sad");
      const reasonBubble = abandonedExam
        ? "Làm dở bài là em dỗi đó, vào làm nốt nha!"
        : staleStudy
        ? "Chủ bỏ em rồi... Lâu chưa học bài mới nè!"
        : "Chủ bỏ em rồi... Chạm vuốt ve em đi mà!";
      showBubbleMessage(reasonBubble, 5200);
    } else if (
      !nextHidden &&
      !isTimedExamPage &&
      (currentStreak >= 2 || lastStudyDate === todayKey) &&
      nextDailyJoyDate !== todayKey
    ) {
      setLastDailyJoyDate(todayKey);
      persistPartial({ lastDailyJoyDate: todayKey });
      const msg =
        currentStreak >= 2
          ? `Chuỗi ${currentStreak} ngày chăm chỉ! Nhảy múa thôi! 💖✨`
          : "Điểm danh học hôm nay rồi! Tuyệt vời quá! 💖";
      triggerJoyBurst(msg, 4200, true);
    }
  }, [
    storageKey,
    allowBottomNav,
    equippedPet.petKey,
    lastStudyDate,
    currentStreak,
    hasInProgressAttempt,
    isTimedExamPage,
    persistPartial,
    showBubbleMessage,
    triggerJoyBurst,
  ]);

  // Theo dõi thay đổi kích thước màn hình & xoay điện thoại để giữ pet và điểm trốn luôn trong khung nhìn
  useEffect(() => {
    const syncViewport = () => {
      const metrics = getViewportMetrics(allowBottomNav);
      setViewport(metrics);
      setPos((prev) =>
        hasCustomPos
          ? clampPosition(
              prev.x,
              prev.y,
              metrics.size,
              metrics.vw,
              metrics.vh,
              metrics.bottomInset
            )
          : getDefaultPosition(
              metrics.size,
              metrics.vw,
              metrics.vh,
              metrics.isMobile,
              metrics.bottomInset
            )
      );
      setHidingSpot((prev) => {
        if (!prev) return null;
        const clamped = clampHidingSpot(
          prev.x,
          prev.y,
          metrics.vw,
          metrics.vh,
          metrics.hasBottomNav ? metrics.bottomInset : 0
        );
        return { ...prev, x: clamped.x, y: clamped.y };
      });
    };

    syncViewport();
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    return () => {
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
    };
  }, [hasCustomPos, allowBottomNav]);

  // Theo dõi thay đổi kích thước/cuộn trang & đổi đường dẫn (đặc biệt trang giảng viên/admin) để giữ pet luôn gọn trong màn hình
  useEffect(() => {
    if (!mounted) return;
    const m0 = getViewportMetrics(allowBottomNav);
    const clamped0 = clampPosition(
      posRef.current.x,
      posRef.current.y,
      m0.size,
      m0.vw,
      m0.vh,
      m0.bottomInset
    );
    if (
      Math.abs(clamped0.x - posRef.current.x) > 1 ||
      Math.abs(clamped0.y - posRef.current.y) > 1
    ) {
      posRef.current = clamped0;
      motionStateRef.current.x = clamped0.x;
      motionStateRef.current.y = clamped0.y;
      setPos(clamped0);
    }
    let scrollRafId: number | null = null;
    const refreshAvoid = () => {
      scrollRafId = null;
      const m = getViewportMetrics(allowBottomNav);
      const cur = posRef.current;
      const isDenseNow = isDenseWorkbenchPath(pathname);
      const petHit = doesRectHitPageContent({
        x: cur.x - 4,
        y: cur.y - 4,
        w: m.size + 8,
        h: m.size + 8,
      });
      const gearSize = isDenseNow ? 20 : 28;
      const gearX = isDenseNow ? 4 : Math.max(0, cur.x);
      const gearY = isDenseNow
        ? m.hasBottomNav
          ? Math.max(0, m.vh - m.bottomInset - gearSize)
          : Math.max(0, m.vh - gearSize - 4)
        : Math.max(0, cur.y - gearSize - 4);
      const gearHit = doesRectHitPageContent({
        x: gearX,
        y: gearY,
        w: gearSize,
        h: gearSize,
      });
      setIsOverContent(petHit);
      setIsGearOverContent(gearHit);
    };
    const onScrollOrMutate = () => {
      if (scrollRafId !== null) return;
      scrollRafId = window.requestAnimationFrame(refreshAvoid);
    };
    const initTimer = window.setTimeout(refreshAvoid, 120);
    const followTimer = window.setTimeout(refreshAvoid, 480);
    const observer =
      typeof MutationObserver !== "undefined" && document.body
        ? new MutationObserver(onScrollOrMutate)
        : null;
    observer?.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: false,
    });
    // Dùng capture: true để bắt cả sự kiện cuộn bên trong bảng/khung overflow lồng nhau
    window.addEventListener("scroll", onScrollOrMutate, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", onScrollOrMutate, { passive: true });
    return () => {
      window.clearTimeout(initTimer);
      window.clearTimeout(followTimer);
      observer?.disconnect();
      if (scrollRafId !== null) window.cancelAnimationFrame(scrollRafId);
      window.removeEventListener("scroll", onScrollOrMutate, true);
      window.removeEventListener("resize", onScrollOrMutate);
    };
  }, [mounted, pathname, allowBottomNav]);

  // Không bao giờ chạy trò trốn tìm trong lúc làm bài kiểm tra tính giờ
  useEffect(() => {
    if (isTimedExamPage && hidingSpot) {
      setHidingSpot(null);
      setPointerDistance(null);
    }
  }, [isTimedExamPage, hidingSpot]);

  const locomotionProfile = useMemo(
    () => getPetLocomotionProfile(equippedPet.petKey),
    [equippedPet.petKey]
  );
  const flyingSpecies = locomotionProfile.kind === "fly";

  useEffect(() => {
    if (!mounted) return;
    const m = getViewportMetrics(allowBottomNav);
    const bounds: PetMotionBounds = {
      vw: m.vw,
      vh: m.vh,
      size: m.size,
      isMobile: m.isMobile,
      isTimedExamPage,
      hasBottomNav: m.hasBottomNav,
      bottomInset: m.bottomInset,
    };
    const ms = motionStateRef.current;
    const allowed = getAllowedWalkBounds(bounds, locomotionProfile.kind);
    ms.x = Math.min(Math.max(ms.x, allowed.minX), allowed.maxX);
    ms.y = Math.min(Math.max(ms.y, allowed.minY), allowed.maxY);
    ms.speed = 0;
    ms.speedRatio = 0;
    const wp = pickSafeWaypoint({
      x: ms.x,
      y: ms.y,
      currentFacing: ms.facing,
      bounds,
      profile: locomotionProfile,
      avoidRects: avoidRectsRef.current,
    });
    ms.targetX = wp.targetX;
    ms.targetY = wp.targetY;
    posRef.current = { x: ms.x, y: ms.y };
    if (containerRef.current) {
      containerRef.current.style.transform = `translate3d(${ms.x.toFixed(2)}px, ${ms.y.toFixed(2)}px, 0)`;
    }
  }, [mounted, equippedPet.petKey, locomotionProfile, isTimedExamPage, allowBottomNav]);

  // Đồng bộ vị trí container ngay frame đầu bằng CSSOM transform (tránh jitter left/top & tránh inline style CSP)
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${posRef.current.x.toFixed(2)}px, ${posRef.current.y.toFixed(2)}px, 0)`;
  }, [mounted, hidden, hidingSpot, pos.x, pos.y]);

  // Vòng lặp vật lý 60fps: chân bước luân phiên, thân nhún theo nhịp, đầu/tai/đuôi quán tính, quay đầu mượt & tránh chữ/nút
  useEffect(() => {
    const activeVisible =
      mounted &&
      Boolean(userId) &&
      !isAuthPage &&
      equippedPet.petKey !== "pet_none" &&
      !hidden &&
      !hidingSpot;

    if (!activeVisible) {
      setIsRoaming(false);
      return;
    }

    let rafId = 0;
    let lastTick = performance.now();
    let lastReactSync = 0;
    let lastPersistAt = Date.now();
    let prevFacing: 1 | -1 = motionStateRef.current.facing;
    let prevRoaming = false;
    let prevPhase: PetBehaviorPhase = motionStateRef.current.phase;

    const step = (nowPerf: number) => {
      const dtSec = Math.min(0.033, Math.max(0.004, (nowPerf - lastTick) / 1000));
      lastTick = nowPerf;
      const nowMs = Date.now();

      const metrics = getViewportMetrics(allowBottomNav);
      const bounds: PetMotionBounds = {
        vw: metrics.vw,
        vh: metrics.vh,
        size: metrics.size,
        isMobile: metrics.isMobile,
        isTimedExamPage,
        hasBottomNav: metrics.hasBottomNav,
        bottomInset: metrics.bottomInset,
      };

      const ms = motionStateRef.current;
      const draggingNow = dragRef.current.active;
      const isDenseNow =
        pathname.startsWith("/admin") ||
        pathname.startsWith("/teacher") ||
        pathname === "/leaderboard";
      const canAutoRoam =
        autoRoam &&
        !isDenseNow &&
        !reduceMotion &&
        !draggingNow &&
        !settingsOpen &&
        !controlsOpen &&
        !isAsleep &&
        !isSulking &&
        !isJoyDance &&
        !isResetting &&
        nowMs >= roamResumeAtRef.current;

      if (canAutoRoam && nowMs - lastAvoidScanRef.current >= 900) {
        avoidRectsRef.current = scanPageAvoidRects(metrics.vw, metrics.vh);
        lastAvoidScanRef.current = nowMs;
      }

      if (draggingNow) {
        ms.x = posRef.current.x;
        ms.y = posRef.current.y;
      }

      const { positionChanged } = stepPetMotion({
        state: ms,
        dtSec,
        profile: locomotionProfile,
        bounds,
        avoidRects: avoidRectsRef.current,
        isDragging: draggingNow,
        canAutoRoam,
      });

      if (!draggingNow) {
        posRef.current = {
          x: Math.round(ms.x * 10) / 10,
          y: Math.round(ms.y * 10) / 10,
        };
      }

      if (containerRef.current && !isResetting) {
        containerRef.current.style.transform = `translate3d(${posRef.current.x.toFixed(2)}px, ${posRef.current.y.toFixed(2)}px, 0)`;
      }

      const curEmotion: "normal" | "joy" | "sulk" | "sleep" = isJoyDance
        ? "joy"
        : isSulking
        ? "sulk"
        : isAsleep
        ? "sleep"
        : "normal";

      const pose = computePetRigPose({
        state: ms,
        profile: locomotionProfile,
        emotionMode: curEmotion,
        isDragging: draggingNow,
        reduceMotion,
      });
      rigRef.current?.applyPose(pose);

      const roamingNow =
        canAutoRoam &&
        curEmotion === "normal" &&
        (ms.phase === "moving" || ms.phase === "decelerating" || ms.phase === "turning") &&
        (ms.speed > 1.5 || ms.phase === "turning");

      if (ms.facing !== prevFacing) {
        prevFacing = ms.facing;
        setFacing(ms.facing === 1 ? "right" : "left");
      }
      if (roamingNow !== prevRoaming) {
        prevRoaming = roamingNow;
        setIsRoaming(roamingNow);
      }
      if (ms.phase !== prevPhase) {
        prevPhase = ms.phase;
        setBehaviorPhase(ms.phase);
      }

      if (
        (positionChanged || ms.phase === "pausing") &&
        nowPerf - lastReactSync >= 180
      ) {
        lastReactSync = nowPerf;
        setPos({
          x: Math.round(posRef.current.x),
          y: Math.round(posRef.current.y),
        });
      }

      if (nowMs - lastPersistAt >= 3000 && ms.phase === "pausing" && !draggingNow) {
        lastPersistAt = nowMs;
        persistPartial({
          x: Math.round(posRef.current.x),
          y: Math.round(posRef.current.y),
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      setIsRoaming(false);
    };
  }, [
    mounted,
    userId,
    isAuthPage,
    equippedPet.petKey,
    locomotionProfile,
    hidden,
    hidingSpot,
    settingsOpen,
    controlsOpen,
    pathname,
    autoRoam,
    reduceMotion,
    isAsleep,
    isSulking,
    isJoyDance,
    isResetting,
    isTimedExamPage,
    allowBottomNav,
    persistPartial,
  ]);

  // Tôn trọng cả cài đặt giảm chuyển động của web và của hệ điều hành
  useEffect(() => {
    if (typeof window === "undefined") return;
    setReduceMotion(readReducedMotionFlag());

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(readReducedMotionFlag());
    mq?.addEventListener?.("change", sync);

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduce-motion"],
    });

    return () => {
      mq?.removeEventListener?.("change", sync);
      observer.disconnect();
    };
  }, []);

  // Tự thu/ẩn mềm khi có modal mở và né nhẹ khi người dùng đang gõ ô nhập hoặc cuộn qua vùng chữ/nút ở Admin/Trang cá nhân
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const syncModalState = () => {
      setIsModalOpen(Number(document.body.dataset.fbuModalCount || "0") > 0);
    };
    syncModalState();

    const onModalChange = (e: Event) => {
      const detail = (e as CustomEvent<{ count?: number }>)?.detail;
      if (typeof detail?.count === "number") {
        setIsModalOpen(detail.count > 0);
      } else {
        syncModalState();
      }
    };

    const isEditableField = (el: EventTarget | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.closest('[data-testid="global-floating-pet"]')) return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      );
    };

    const checkOverlapWithEl = (el: HTMLElement | null) => {
      if (!el) {
        setIsOverFocusedField(false);
        return;
      }
      const r = el.getBoundingClientRect();
      const px = posRef.current.x;
      const py = posRef.current.y;
      const sz = viewport.size;
      const pad = 12;
      const overlaps =
        px < r.right + pad &&
        px + sz > r.left - pad &&
        py < r.bottom + pad &&
        py + sz > r.top - pad;
      setIsOverFocusedField(overlaps);
    };

    const onFocusIn = (e: FocusEvent) => {
      if (isEditableField(e.target)) {
        setIsFormFocused(true);
        checkOverlapWithEl(e.target);
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement;
        if (isEditableField(active)) {
          setIsFormFocused(true);
          checkOverlapWithEl(active);
        } else {
          setIsFormFocused(false);
          setIsOverFocusedField(false);
        }
      }, 60);
    };

    let focusScrollRaf: number | null = null;
    const onScrollOrResize = () => {
      if (focusScrollRaf !== null) return;
      focusScrollRaf = window.requestAnimationFrame(() => {
        focusScrollRaf = null;
        if (isEditableField(document.activeElement)) {
          checkOverlapWithEl(document.activeElement);
        }
      });
    };

    window.addEventListener("fbu-modal-state-change", onModalChange);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    return () => {
      if (focusScrollRaf !== null) window.cancelAnimationFrame(focusScrollRaf);
      window.removeEventListener("fbu-modal-state-change", onModalChange);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [allowBottomNav, pathname, viewport.size]);

  const scheduleSleepReset = useCallback(() => {
    clearTimer(sleepTimerRef);
    setIsAsleep(false);
    if (isSulking || isJoyDance || hidingSpot) return;
    sleepTimerRef.current = window.setTimeout(() => {
      setIsAsleep(true);
    }, SLEEP_AFTER_MS);
  }, [isSulking, isJoyDance, hidingSpot]);

  // Lâu không thao tác -> ngủ (Zzz); lâu không chạm pet -> dỗi nhẹ (ngoài giờ làm bài)
  useEffect(() => {
    if (!userId || hidden || equippedPet.petKey === "pet_none" || isAuthPage) {
      clearTimer(sleepTimerRef);
      clearTimer(sulkTimerRef);
      return;
    }

    scheduleSleepReset();

    clearTimer(sulkTimerRef);
    if (!isTimedExamPage && !hidingSpot && !isSulking && !isJoyDance) {
      sulkTimerRef.current = window.setTimeout(() => {
        setIsAsleep(false);
        setIsSulking(true);
        setMood("sad");
        showBubbleMessage(
          SULK_QUOTES[sulkQuoteIndexRef.current % SULK_QUOTES.length],
          4200
        );
        sulkQuoteIndexRef.current += 1;
      }, SULK_IDLE_MS);
    }

    const wakeActivity = () => {
      scheduleSleepReset();
    };

    window.addEventListener("pointerdown", wakeActivity, { passive: true });
    window.addEventListener("keydown", wakeActivity, { passive: true });
    window.addEventListener("touchstart", wakeActivity, { passive: true });
    window.addEventListener("scroll", wakeActivity, { passive: true });

    return () => {
      clearTimer(sleepTimerRef);
      clearTimer(sulkTimerRef);
      window.removeEventListener("pointerdown", wakeActivity);
      window.removeEventListener("keydown", wakeActivity);
      window.removeEventListener("touchstart", wakeActivity);
      window.removeEventListener("scroll", wakeActivity);
    };
  }, [
    userId,
    hidden,
    equippedPet.petKey,
    isAuthPage,
    isTimedExamPage,
    hidingSpot,
    isSulking,
    isJoyDance,
    scheduleSleepReset,
    showBubbleMessage,
  ]);

  // Lịch hẹn thỉnh thoảng rủ trốn tìm ngoài giờ kiểm tra khi tính năng đang bật
  useEffect(() => {
    clearTimer(hideSeekTimerRef);
    if (
      !mounted ||
      !userId ||
      hidden ||
      reduceMotion ||
      equippedPet.petKey === "pet_none" ||
      isAuthPage ||
      isTimedExamPage ||
      isDenseWorkbenchPath(pathname) ||
      !hideAndSeekEnabled ||
      hidingSpot
    ) {
      return;
    }

    hideSeekTimerRef.current = window.setTimeout(() => {
      const metrics = getViewportMetrics(allowBottomNav);
      const spot = pickHidingSpot(
        metrics.vw,
        metrics.vh,
        metrics.hasBottomNav ? metrics.bottomInset : 0
      );
      setHidingSpot(spot);
      setPointerDistance(null);
      setIsAsleep(false);
      setIsSulking(false);
      setIsJoyDance(false);
      setSettingsOpen(false);
    }, AUTO_HIDE_SEEK_MS);

    return () => {
      clearTimer(hideSeekTimerRef);
    };
  }, [
    mounted,
    userId,
    hidden,
    reduceMotion,
    equippedPet.petKey,
    isAuthPage,
    isTimedExamPage,
    hideAndSeekEnabled,
    hidingSpot,
    allowBottomNav,
    pathname,
  ]);

  // Tính khoảng cách con trỏ hoặc điểm chạm để cập nhật gợi ý Nóng / Ấm / Lạnh
  useEffect(() => {
    if (!hidingSpot) return;

    const updateDistance = (clientX: number, clientY: number, force: boolean) => {
      const now = Date.now();
      if (!force && now - lastMoveSampleRef.current < 90) return;
      lastMoveSampleRef.current = now;
      const cx = hidingSpot.x + 34;
      const cy = hidingSpot.y + 28;
      const dist = Math.round(Math.hypot(clientX - cx, clientY - cy));
      setPointerDistance(dist);
    };

    const onMove = (e: PointerEvent) => updateDistance(e.clientX, e.clientY, false);
    const onDown = (e: PointerEvent) => updateDistance(e.clientX, e.clientY, true);

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [hidingSpot]);

  // Lắng nghe sự kiện phản ứng từ bài làm, ôn tập, trang kết quả & tặng Xu Chăm
  useEffect(() => {
    const onReaction = (e: Event) => {
      const detail = (e as CustomEvent<PetReactionEventDetail>).detail;
      if (!detail) return;

      clearTimer(moodTimerRef);
      clearTimer(speechTimerRef);
      clearTimer(celebrateTimerRef);
      clearTimer(heartsTimerRef);
      clearTimer(joyTimerRef);

      setIsAsleep(false);

      if (detail.clearSulk) {
        setIsSulking(false);
        const now = Date.now();
        setLastPetTouchAt(now);
        persistPartial({ lastPetTouchAt: now });
      }

      if (detail.emotion === "sulk") {
        setIsSulking(true);
        setIsJoyDance(false);
        setCelebrating(false);
        setShowHearts(false);
        setMood("sad");
        setMoodNonce((n) => n + 1);
        showBubbleMessage(detail.message || "Chủ bỏ em rồi...", detail.durationMs ?? 4500);
        return;
      }

      if (detail.emotion === "joy") {
        triggerJoyBurst(
          detail.message ?? JOY_QUOTES[0],
          detail.durationMs ?? 3800,
          detail.celebrate !== false
        );
        return;
      }

      const nextMood = detail.mood || "idle";
      setMood(nextMood);
      setMoodNonce((n) => n + 1);

      if (detail.message !== undefined) {
        showBubbleMessage(detail.message, detail.durationMs ?? 3200);
      }

      if (detail.hearts) {
        setShowHearts(true);
        heartsTimerRef.current = window.setTimeout(() => {
          setShowHearts(false);
        }, detail.durationMs ?? 2800);
      }

      if (detail.celebrate) {
        setCelebrating(true);
        celebrateTimerRef.current = window.setTimeout(() => {
          setCelebrating(false);
        }, detail.durationMs ?? 2800);
      } else {
        setCelebrating(false);
      }

      const durationMs = detail.durationMs ?? 3200;
      if (nextMood !== "idle") {
        moodTimerRef.current = window.setTimeout(() => {
          setMood("idle");
        }, durationMs);
      }
    };

    window.addEventListener(PET_REACTION_EVENT, onReaction);
    return () => {
      window.removeEventListener(PET_REACTION_EVENT, onReaction);
    };
  }, [persistPartial, showBubbleMessage, triggerJoyBurst]);

  const showQuickControlsTemporarily = useCallback(() => {
    setControlsOpen(true);
    clearTimer(controlsTimerRef);
    controlsTimerRef.current = window.setTimeout(() => {
      setControlsOpen(false);
    }, 4200);
  }, []);

  const triggerTapReaction = useCallback(
    (pointerType: string) => {
      const now = Date.now();
      setLastPetTouchAt(now);
      persistPartial({ lastPetTouchAt: now });
      scheduleSleepReset();

      if (isSulking) {
        // Vuốt ve làm pet hết dỗi ngay, mắt cười & tung tim
        triggerJoyBurst("Hết dỗi rồi nè! Mình học tiếp nhé! 💖", 3200, true);
        if (pointerType === "touch") showQuickControlsTemporarily();
        return;
      }

      clearTimer(moodTimerRef);
      clearTimer(heartsTimerRef);

      const nextLine = STUDY_QUOTES[quoteIndexRef.current % STUDY_QUOTES.length];
      quoteIndexRef.current += 1;

      setIsAsleep(false);
      setMood("happy");
      setMoodNonce((n) => n + 1);
      setShowHearts(true);
      showBubbleMessage(nextLine, 3600);

      moodTimerRef.current = window.setTimeout(() => {
        setMood("idle");
      }, 1700);
      heartsTimerRef.current = window.setTimeout(() => {
        setShowHearts(false);
      }, 1800);

      if (pointerType === "touch") {
        showQuickControlsTemporarily();
      }
    },
    [
      isSulking,
      persistPartial,
      scheduleSleepReset,
      showBubbleMessage,
      showQuickControlsTemporarily,
      triggerJoyBurst,
    ]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-pet-control="true"]')) {
      return;
    }

    e.stopPropagation();
    scheduleSleepReset();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Một số trình duyệt cũ không hỗ trợ capture đầy đủ
    }

    dragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      pointerType: e.pointerType || "mouse",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: pos.x,
      startY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
      return;
    }

    if (!drag.moved) {
      drag.moved = true;
      setIsDragging(true);
      setIsRoaming(false);
      setControlsOpen(false);
      setSettingsOpen(false);
    }

    e.preventDefault();
    e.stopPropagation();

    const clamped = clampPosition(
      drag.startX + dx,
      drag.startY + dy,
      viewport.size,
      viewport.vw,
      viewport.vh,
      viewport.bottomInset
    );
    posRef.current = clamped;
    motionStateRef.current.x = clamped.x;
    motionStateRef.current.y = clamped.y;
    motionStateRef.current.vx = 0;
    motionStateRef.current.vy = 0;
    motionStateRef.current.speed = 0;
    motionStateRef.current.speedRatio = 0;
    if (containerRef.current) {
      containerRef.current.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`;
    }
    setPos(clamped);
  };

  const finishPointerInteraction = (
    e: React.PointerEvent<HTMLDivElement>,
    cancelled: boolean
  ) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Bỏ qua nếu pointer capture đã được giải phóng
    }

    const wasMoved = drag.moved;
    const pointerType = drag.pointerType;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    dragRef.current.pointerId = null;
    setIsDragging(false);

    if (wasMoved) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickUntilRef.current = Date.now() + 260;

      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      const finalPos = clampPosition(
        drag.startX + dx,
        drag.startY + dy,
        viewport.size,
        viewport.vw,
        viewport.vh,
        viewport.bottomInset
      );
      posRef.current = finalPos;
      setPos(finalPos);
      if (containerRef.current) {
        containerRef.current.style.transform = `translate3d(${finalPos.x}px, ${finalPos.y}px, 0)`;
      }
      setHasCustomPos(true);
      const metrics = getViewportMetrics(allowBottomNav);
      const bounds: PetMotionBounds = {
        vw: metrics.vw,
        vh: metrics.vh,
        size: metrics.size,
        isMobile: metrics.isMobile,
        isTimedExamPage,
        hasBottomNav: metrics.hasBottomNav,
        bottomInset: metrics.bottomInset,
      };
      const ms = motionStateRef.current;
      const allowed = getAllowedWalkBounds(bounds, locomotionProfile.kind);
      ms.x = finalPos.x;
      ms.y = finalPos.y;
      ms.vx = 0;
      ms.vy = 0;
      ms.speed = 0;
      ms.speedRatio = 0;
      ms.settleTimer = 0.28;
      ms.phase = "pausing";
      ms.phaseTimer = 0.65;

      const freshAvoid = scanPageAvoidRects(metrics.vw, metrics.vh);
      avoidRectsRef.current = freshAvoid;
      lastAvoidScanRef.current = Date.now();
      const nextWp = pickSafeWaypoint({
        x: Math.min(Math.max(finalPos.x, allowed.minX), allowed.maxX),
        y: Math.min(Math.max(finalPos.y, allowed.minY), allowed.maxY),
        currentFacing: ms.facing,
        bounds,
        profile: locomotionProfile,
        avoidRects: freshAvoid,
      });
      ms.targetX = nextWp.targetX;
      ms.targetY = nextWp.targetY;
      ms.targetFacing = ms.facing;

      const resumeAt = Date.now() + ROAM_RESUME_AFTER_DRAG_MS;
      roamResumeAtRef.current = resumeAt;
      setFacing(ms.facing === 1 ? "right" : "left");
      persistPartial({
        x: finalPos.x,
        y: finalPos.y,
        hasCustomPos: true,
        hidden: false,
      });
      return;
    }

    if (!cancelled) {
      e.stopPropagation();
      suppressClickUntilRef.current = Date.now() + 260;
      triggerTapReaction(pointerType);
    }
  };

  const handleResetCorner = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    const def = getDefaultPosition(
      viewport.size,
      viewport.vw,
      viewport.vh,
      viewport.isMobile,
      viewport.bottomInset
    );
    setIsResetting(true);
    clearTimer(resetAnimTimerRef);
    resetAnimTimerRef.current = window.setTimeout(() => {
      setIsResetting(false);
    }, 260);
    setPos(def);
    posRef.current = def;
    if (containerRef.current) {
      containerRef.current.style.transform = `translate3d(${def.x}px, ${def.y}px, 0)`;
    }
    setHasCustomPos(false);
    setHidingSpot(null);
    setPointerDistance(null);
    setControlsOpen(false);
    roamResumeAtRef.current = Date.now() + 1800;
    motionStateRef.current = createInitialPetMotionState(
      def.x,
      def.y,
      {
        vw: viewport.vw,
        vh: viewport.vh,
        size: viewport.size,
        isMobile: viewport.isMobile,
        isTimedExamPage,
        hasBottomNav: viewport.hasBottomNav,
        bottomInset: viewport.bottomInset,
      },
      locomotionProfile
    );
    motionStateRef.current.settleTimer = 0.28;
    setFacing(motionStateRef.current.facing === 1 ? "right" : "left");
    persistPartial({
      x: def.x,
      y: def.y,
      hasCustomPos: false,
      hidden: false,
    });
  };

  const handleHidePet = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setHidden(true);
    setControlsOpen(false);
    setSettingsOpen(false);
    setHidingSpot(null);
    persistPartial({ hidden: true });
  };

  const handleRestorePet = () => {
    const metrics = getViewportMetrics(allowBottomNav);
    const nextPos = hasCustomPos
      ? clampPosition(
          pos.x,
          pos.y,
          metrics.size,
          metrics.vw,
          metrics.vh,
          metrics.bottomInset
        )
      : getDefaultPosition(
          metrics.size,
          metrics.vw,
          metrics.vh,
          metrics.isMobile,
          metrics.bottomInset
        );
    setPos(nextPos);
    setHidden(false);
    scheduleSleepReset();
    persistPartial({
      x: nextPos.x,
      y: nextPos.y,
      hidden: false,
    });
  };

  const handleStartHideAndSeek = () => {
    if (isTimedExamPage || !hideAndSeekEnabled) return;
    const metrics = getViewportMetrics(allowBottomNav);
    const spot = pickHidingSpot(
      metrics.vw,
      metrics.vh,
      metrics.hasBottomNav ? metrics.bottomInset : 0
    );
    setSettingsOpen(false);
    setControlsOpen(false);
    setIsAsleep(false);
    setIsSulking(false);
    setIsJoyDance(false);
    setPointerDistance(null);
    setHidingSpot(spot);
  };

  const handleFoundHiddenPet = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const nextFound = foundCount + 1;
    const now = Date.now();
    setFoundCount(nextFound);
    setLastPetTouchAt(now);
    setHidingSpot(null);
    setPointerDistance(null);
    persistPartial({ foundCount: nextFound, lastPetTouchAt: now });
    triggerJoyBurst(
      `Á tìm thấy em rồi! 🎉 (Đã tìm ${nextFound} lần)`,
      4000,
      true
    );
  };

  const handleRecallFromHiding = () => {
    setHidingSpot(null);
    setPointerDistance(null);
    setSettingsOpen(false);
    handleResetCorner();
    showBubbleMessage("Em quay lại đây rồi nè!", 2600);
  };

  const handleToggleHideAndSeekSetting = () => {
    const next = !hideAndSeekEnabled;
    setHideAndSeekEnabled(next);
    if (!next && hidingSpot) {
      setHidingSpot(null);
      setPointerDistance(null);
    }
    persistPartial({ hideAndSeekEnabled: next });
  };

  const handleSetAutoRoamMode = (nextRoam: boolean) => {
    setAutoRoam(nextRoam);
    if (nextRoam) {
      const m = getViewportMetrics(allowBottomNav);
      const bounds: PetMotionBounds = {
        vw: m.vw,
        vh: m.vh,
        size: m.size,
        isMobile: m.isMobile,
        isTimedExamPage,
        hasBottomNav: m.hasBottomNav,
        bottomInset: m.bottomInset,
      };
      const ms = motionStateRef.current;
      ms.x = posRef.current.x;
      ms.y = posRef.current.y;
      ms.speed = 0;
      ms.speedRatio = 0;
      const wp = pickSafeWaypoint({
        x: ms.x,
        y: ms.y,
        currentFacing: ms.facing,
        bounds,
        profile: locomotionProfile,
        avoidRects: avoidRectsRef.current,
      });
      ms.targetX = wp.targetX;
      ms.targetY = wp.targetY;
      ms.phase = "moving";
      roamResumeAtRef.current = Date.now() + 180;
      setFacing(ms.facing === 1 ? "right" : "left");
    } else {
      setIsRoaming(false);
      motionStateRef.current.phase = "pausing";
      motionStateRef.current.vx = 0;
      motionStateRef.current.vy = 0;
      motionStateRef.current.speed = 0;
      motionStateRef.current.speedRatio = 0;
    }
    persistPartial({
      x: posRef.current.x,
      y: posRef.current.y,
      autoRoam: nextRoam,
    });
  };

  useEffect(() => {
    if (!mounted) return;
    const isDenseNow = isDenseWorkbenchPath(pathname);
    if (!isDenseNow || hasCustomPos) return;
    const m = getViewportMetrics(allowBottomNav);
    const def = getDefaultPosition(
      m.size,
      m.vw,
      m.vh,
      m.isMobile,
      m.bottomInset
    );
    posRef.current = def;
    setPos(def);
    motionStateRef.current.x = def.x;
    motionStateRef.current.y = def.y;
    motionStateRef.current.targetX = def.x;
    motionStateRef.current.targetY = def.y;
    motionStateRef.current.vx = 0;
    motionStateRef.current.vy = 0;
    motionStateRef.current.speed = 0;
    motionStateRef.current.speedRatio = 0;
    if (containerRef.current) {
      containerRef.current.style.transform = `translate3d(${def.x.toFixed(2)}px, ${def.y.toFixed(2)}px, 0)`;
    }
  }, [mounted, pathname, hasCustomPos, allowBottomNav]);

  const settingsPlacement = useMemo(() => {
    const canFitBelow = pos.y + 320 < viewport.vh - viewport.bottomInset;
    const showBelow = pos.y < 230 && canFitBelow;
    const alignRight = pos.x > viewport.vw * 0.52;
    const verticalCls = showBelow ? "top-full mt-10" : "bottom-full mb-10";
    const horizontalCls = alignRight ? "right-0" : "left-0";
    return `${verticalCls} ${horizontalCls}`;
  }, [pos.x, pos.y, viewport.vw, viewport.vh, viewport.bottomInset]);

  const controlsOnLeft = pos.x > viewport.vw * 0.62;
  const controlsTopAligned = pos.y < 96;

  if (
    !mounted ||
    !userId ||
    isAuthPage ||
    !equippedPet.petKey ||
    equippedPet.petKey === "pet_none"
  ) {
    return null;
  }

  if (hidden) {
    return (
      <button
        type="button"
        data-testid="floating-pet-restore-btn"
        aria-label={`Hiện pet ${equippedPet.petName}`}
        onClick={handleRestorePet}
        title={`Hiện thú cưng ${equippedPet.petName}`}
        className={`group no-print fixed left-2 sm:left-2.5 z-[25] inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-full border border-amber-300/90 bg-white/90 px-2 text-xs font-bold text-slate-800 opacity-80 shadow-md backdrop-blur-xs transition-all hover:opacity-100 hover:scale-105 focus-visible:opacity-100 ${
          isModalOpen ? "pointer-events-none opacity-0" : ""
        } ${
          allowBottomNav
            ? "bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-2.5"
            : "bottom-2.5"
        }`}
      >
        <span aria-hidden="true" className="text-sm leading-none">
          🐾
        </span>
        <span className="sr-only group-hover:not-sr-only group-focus-visible:not-sr-only whitespace-nowrap pr-0.5 text-[11px]">
          Hiện pet
        </span>
      </button>
    );
  }

  const showPremiumDecor =
    isPremiumUser || (equippedPet.isPremiumPet && isPremiumAccount);

  // Chế độ trốn tìm (núp góc, chỉ lộ tai/đầu hoặc đuôi + dấu chân lấp lánh + gợi ý khoảng cách)
  if (hidingSpot && !isTimedExamPage) {
    return (
      <>
        <button
          type="button"
          data-testid="floating-pet-hiding-spot"
          data-pet-emotion="hiding"
          data-pet-hiding="true"
          onClick={handleFoundHiddenPet}
          style={{
            left: `${hidingSpot.x}px`,
            top: `${hidingSpot.y}px`,
          }}
          aria-label={`Tìm thấy ${equippedPet.petName}`}
          title="Bấm vào thú cưng đang trốn!"
          className={`no-print fixed z-[30] flex h-14 w-[68px] cursor-pointer items-end justify-center overflow-visible rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-opacity duration-200 ${
            isModalOpen ? "pointer-events-none opacity-0" : ""
          }`}
        >
          {/* Phần đầu / tai thú cưng lấp ló phía trên bụi lá */}
          <div
            className={`pointer-events-none relative h-9 w-12 overflow-hidden ${
              reduceMotion ? "" : "fbu-pet-peek"
            }`}
          >
            <div className="h-14 w-12 -mt-0.5">
              <PetSprite
                petKey={equippedPet.petKey}
                state="wave"
                sizeClass="h-14 w-12"
                alt={equippedPet.petName}
                interactive={false}
                showSpeechBubble={false}
                animate={!reduceMotion}
              />
            </div>
          </div>

          {/* Bụi lá che nửa thân dưới */}
          <svg
            aria-hidden="true"
            viewBox="0 0 80 30"
            className="pointer-events-none absolute -bottom-0.5 left-1/2 h-7 w-16 -translate-x-1/2 drop-shadow-sm"
          >
            <path
              d="M6 28 C6 15, 18 10, 26 16 C31 7, 49 7, 54 16 C62 10, 74 15, 74 28 Z"
              fill="#22c55e"
              stroke="#15803d"
              strokeWidth="2"
            />
            <path
              d="M16 28 C18 19, 28 17, 34 23 C40 16, 48 17, 52 24 C57 19, 64 21, 66 28 Z"
              fill="#4ade80"
            />
          </svg>

          {/* Dấu chân lấp lánh bên cạnh chỗ trốn */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -right-2 -top-1 text-sm drop-shadow-xs ${
              reduceMotion ? "" : "fbu-pet-paw-glow"
            }`}
          >
            🐾✨
          </span>
        </button>

        {/* Thanh gợi ý từng bước + Nút gọi pet về ngay */}
        <div
          data-testid="floating-pet-hideseek-hud"
          className={`no-print fixed left-3 sm:left-4 z-[30] max-w-[min(295px,calc(100vw-24px))] rounded-2xl border border-amber-300 bg-white/95 p-3 text-slate-800 shadow-xl backdrop-blur-xs transition-opacity duration-200 ${
            isModalOpen ? "pointer-events-none opacity-0" : ""
          } ${
            allowBottomNav
              ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-4"
              : "bottom-4"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-900">
              <span>🙈</span>
              <span>{equippedPet.petName} đang trốn tìm!</span>
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums">
              Đã tìm: {foundCount}
            </span>
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-700">
            📍 {hidingSpot.locationHint}
          </p>
          <p
            data-testid="floating-pet-distance-hint"
            className="mt-0.5 text-[11px] font-bold text-indigo-700"
          >
            {getDistanceHintText(pointerDistance)}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              data-testid="floating-pet-recall-btn"
              onClick={handleRecallFromHiding}
              className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-400"
            >
              Gọi pet về ngay
            </button>
            <button
              type="button"
              onClick={handleToggleHideAndSeekSetting}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
            >
              Tắt trò này
            </button>
          </div>
        </div>
      </>
    );
  }

  const effectiveEmotion: PetEmotionMode = isJoyDance
    ? "joy"
    : isSulking
    ? "sulk"
    : isAsleep
    ? "sleep"
    : "normal";

  const isDenseWorkbench = isDenseWorkbenchPath(pathname);

  const isInteractingWithPet = settingsOpen || controlsOpen || isDragging;
  const dockGearToSafeCorner =
    !isDragging &&
    !controlsOpen &&
    !settingsOpen &&
    (isDenseWorkbench || isOverContent || isGearOverContent);
  const shouldCompactDock =
    !isInteractingWithPet &&
    (isOverFocusedField || isDenseWorkbench || isFormFocused);

  const activeRoaming =
    isRoaming &&
    !isDenseWorkbench &&
    effectiveEmotion === "normal" &&
    !isDragging &&
    !settingsOpen &&
    !controlsOpen &&
    !reduceMotion &&
    !isFormFocused &&
    !isModalOpen;

  const effectiveMood: PetAnimationState =
    effectiveEmotion === "joy"
      ? "happy"
      : effectiveEmotion === "sulk"
      ? "sad"
      : effectiveEmotion === "sleep"
      ? "sleep"
      : mood;

  const emotionLabel =
    effectiveEmotion === "joy"
      ? "Vui nhảy múa"
      : effectiveEmotion === "sulk"
      ? "Đang dỗi"
      : effectiveEmotion === "sleep"
      ? "Đang ngủ"
      : activeRoaming
      ? locomotionProfile.kind === "fly"
        ? "Đang bay dạo"
        : locomotionProfile.kind === "swim"
        ? "Đang bơi lượn"
        : locomotionProfile.kind === "hop"
        ? "Đang nhảy dạo"
        : locomotionProfile.kind === "crawl"
        ? "Đang bò chậm"
        : "Đang đi dạo"
      : "Đứng yên";

  return (
    <>
    <div
      ref={containerRef}
      data-testid="global-floating-pet"
      data-pet-key={equippedPet.petKey}
      data-pet-mood={effectiveMood}
      data-pet-emotion={effectiveEmotion}
      data-pet-roaming={activeRoaming ? "true" : "false"}
      data-pet-auto-roam={autoRoam ? "true" : "false"}
      data-pet-behavior={isDragging ? "dragging" : behaviorPhase}
      data-pet-facing={facing}
      data-pet-locomotion={locomotionProfile.kind}
      data-pet-premium={showPremiumDecor ? "true" : "false"}
      data-pet-sleeping={isAsleep ? "true" : "false"}
      data-pet-hiding="false"
      data-pet-compact={shouldCompactDock ? "true" : "false"}
      data-pet-overlap-pass={isOverContent && !isInteractingWithPet ? "true" : "false"}
      data-pet-gear-docked={dockGearToSafeCorner ? "true" : "false"}
      onMouseEnter={() => {
        if (!isOverContent) {
          setControlsOpen(true);
          clearTimer(controlsTimerRef);
        }
      }}
      onMouseLeave={() => {
        if (!settingsOpen) {
          setControlsOpen(false);
        }
      }}
      className={`group no-print fixed top-0 left-0 z-[24] h-12 w-12 sm:h-14 sm:w-14 overflow-visible will-change-transform rounded-2xl transition-opacity duration-150 ${
        isModalOpen
          ? "pointer-events-none opacity-0"
          : (isOverFocusedField || isOverContent) && !isInteractingWithPet
          ? "pointer-events-none"
          : "opacity-100"
      }`}
    >
      {/* Vùng chạm/kéo thú cưng riêng biệt — mờ mạnh & cho bấm xuyên khi đè chữ/nút/bảng/nhãn, vẫn giữ nguyên animation */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`${equippedPet.petName} — ${emotionLabel}. Kéo để di chuyển hoặc chạm để tương tác`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointerInteraction(e, false)}
        onPointerCancel={(e) => finishPointerInteraction(e, true)}
        onClick={(e) => {
          if (Date.now() < suppressClickUntilRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            triggerTapReaction("keyboard");
          }
        }}
        className={`relative h-full w-full touch-none select-none overflow-visible rounded-2xl origin-bottom-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
          (isOverContent || isOverFocusedField) && !isInteractingWithPet
            ? "pointer-events-none opacity-[0.06] scale-[0.68]"
            : shouldCompactDock
            ? "pointer-events-auto scale-[0.72] hover:scale-100"
            : isDenseWorkbench && !isInteractingWithPet
            ? "pointer-events-auto scale-[0.84] hover:scale-100"
            : "pointer-events-auto scale-100"
        } ${
          isDragging
            ? "cursor-grabbing drop-shadow-[0_14px_24px_rgba(15,23,42,0.34)]"
            : "cursor-grab drop-shadow-[0_8px_16px_rgba(15,23,42,0.18)]"
        } ${
          isResetting && !reduceMotion
            ? "transition-transform duration-200 ease-out"
            : ""
        }`}
      >
        {/* Hào quang vàng dịu dành riêng cho thú cưng Premium */}
        {showPremiumDecor && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-1.5 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.38)_0%,rgba(245,158,11,0.12)_58%,transparent_76%)] ${
              reduceMotion ? "" : "fbu-pet-premium-halo"
            }`}
          />
        )}

        {/* Vương miện nhỏ góc trên phải khi mang thú cưng Premium */}
        {showPremiumDecor && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 -right-1 z-20 inline-flex h-5 w-5 items-center justify-center rounded-full border border-amber-200 bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-amber-950 shadow-sm"
          >
            <Crown className="h-3 w-3" />
          </span>
        )}

        {/* Biểu cảm trực quan trên hình pet khi DỖI: quay lưng + đám mây hờn dỗi + khoanh tay */}
        {effectiveEmotion === "sulk" && (
          <div
            data-testid="floating-pet-sulk-visual"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 overflow-visible"
          >
            <svg
              viewBox="0 0 36 28"
              className="absolute -top-2.5 -left-1 h-6 w-7 drop-shadow-xs"
            >
              <path
                d="M9 22 C4 22, 2 18, 4 14 C3 9, 8 5, 13 7 C17 3, 25 4, 27 10 C32 10, 34 15, 31 19 C32 21, 29 22, 25 22 Z"
                fill="#cbd5e1"
                stroke="#475569"
                strokeWidth="1.8"
              />
              <path
                d="M13 12 L16 15 M16 12 L13 15 M20 11 L23 15"
                stroke="#be123c"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
            {/* Khoanh tay & mặt dỗi mini giúp nhìn rõ biểu cảm dỗi */}
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-slate-300 bg-slate-100/95 px-1.5 py-0.2 text-[9px] font-extrabold text-slate-700 shadow-xs whitespace-nowrap">
              😤 Hứ!
            </span>
          </div>
        )}

        {/* Biểu cảm trực quan trên hình pet khi VUI NHẢY MÚA: mắt cười + tim + sao */}
        {(effectiveEmotion === "joy" || showHearts || celebrating) && (
          <div
            data-testid="floating-pet-joy-effects"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 overflow-visible"
          >
            {effectiveEmotion === "joy" && (
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-pink-200 bg-pink-50/95 px-1.5 py-0.2 text-[9px] font-extrabold text-pink-700 shadow-xs whitespace-nowrap">
                ^ ◡ ^
              </span>
            )}
            {(showHearts || effectiveEmotion === "joy") &&
              !reduceMotion &&
              HEART_OFFSETS.map((item, idx) => (
                <span
                  key={`heart-${idx}`}
                  style={{
                    top: item.top,
                    left: item.left,
                    animationDelay: item.delay,
                  }}
                  className="fbu-pet-heart-float absolute text-xs drop-shadow-xs"
                >
                  {idx % 2 === 0 ? "❤️" : "💖"}
                </span>
              ))}
            {celebrating &&
              !reduceMotion &&
              SPARKLE_OFFSETS.map((item, idx) => (
                <span
                  key={`spark-${idx}`}
                  style={{
                    top: item.top,
                    left: item.left,
                    animationDelay: item.delay,
                  }}
                  className="fbu-pet-sparkle absolute text-xs font-black text-amber-400 drop-shadow-xs"
                >
                  ✦
                </span>
              ))}
          </div>
        )}

        {/* Hiệu ứng chữ Zzz khi thú cưng ngủ */}
        {isAsleep && effectiveEmotion === "sleep" && (
          <div
            data-testid="floating-pet-zzz"
            aria-hidden="true"
            className="pointer-events-none absolute -top-3 right-1 z-20 flex items-center gap-0.5 font-extrabold text-indigo-500"
          >
            <span
              className={`text-xs drop-shadow-xs ${
                reduceMotion ? "" : "fbu-pet-zzz"
              }`}
            >
              Z
            </span>
            <span
              style={reduceMotion ? undefined : { animationDelay: "550ms" }}
              className={`text-[10px] drop-shadow-xs ${
                reduceMotion ? "" : "fbu-pet-zzz"
              }`}
            >
              z
            </span>
          </div>
        )}

        {/* Bụi chân / luồng gió nhỏ phía sau khi pet đang tự đi bộ hoặc bay */}
        {activeRoaming && (
          <span
            aria-hidden="true"
            className={`fbu-pet-trail-puff pointer-events-none absolute bottom-1 z-10 text-[10px] ${
              facing === "right" ? "-left-2.5" : "-right-2.5"
            }`}
          >
            {flyingSpecies ? "✨" : "💨"}
          </span>
        )}

        {/* Khung vẽ SVG đa khớp chuyển động thực sự — chân bước luân phiên, thân nhún, cánh vỗ, đầu/tai/đuôi quán tính */}
        <div
          key={`emotion-${effectiveEmotion}`}
          className={`relative flex h-full w-full items-center justify-center overflow-visible transition-transform duration-150 ${
            isDragging ? "scale-105" : ""
          } ${reduceMotion || activeRoaming ? "" : "fbu-pet-emotion-pop"}`}
        >
          <ArticulatedPetSvg
            ref={rigRef}
            petKey={equippedPet.petKey}
            alt={equippedPet.petName}
            className="h-full w-full pointer-events-none"
          />
        </div>
      </div>

      {/* Bong bóng câu động viên tự căn trong màn hình (ở trang quản trị/giảng viên/bảng dày chỉ hiện khi người dùng chủ động chạm/rê chuột vào pet để không che tiêu đề hay huy hiệu) */}
      {speech && !isDragging && !settingsOpen && !(isDenseWorkbench && !controlsOpen) && (
        <div
          data-testid="floating-pet-bubble"
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute z-20 w-max max-w-[min(220px,calc(100vw-24px))] break-words rounded-2xl border px-3 py-1.5 text-[11px] font-bold leading-snug shadow-lg ${
            pos.y < 105 ? "top-full mt-11" : "bottom-full mb-11"
          } ${
            pos.x < viewport.vw * 0.34
              ? "left-0"
              : pos.x > viewport.vw * 0.64
              ? "right-0"
              : "left-1/2 -translate-x-1/2"
          } ${
            effectiveEmotion === "sulk"
              ? "border-slate-300 bg-slate-100 text-slate-800"
              : effectiveMood === "sad"
              ? "border-sky-300 bg-sky-50 text-sky-900"
              : effectiveEmotion === "joy"
              ? "border-pink-300 bg-pink-50 text-pink-900"
              : showPremiumDecor
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-slate-200 bg-white text-slate-800"
          }`}
        >
          {speech}
        </div>
      )}

      {/* Thanh điều khiển gắn mép ngoài — chỉ hiện cạnh pet khi không bị neo ra góc an toàn */}
      {!isDragging && !dockGearToSafeCorner && !isDenseWorkbench && !isOverContent && !isGearOverContent && (
        <div
          data-pet-control="true"
          className={`absolute z-40 flex items-center gap-0.5 rounded-full border border-slate-200/90 bg-white/95 p-0.5 shadow-md backdrop-blur-xs pointer-events-auto transition-opacity duration-150 ${
            controlsOnLeft ? "right-0" : "left-0"
          } ${controlsTopAligned ? "top-full mt-1" : "bottom-full mb-1"}`}
        >
          <button
            type="button"
            data-pet-control="true"
            data-testid="floating-pet-settings-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setSettingsOpen((prev) => !prev);
            }}
            title="Cài đặt thú cưng & Trò trốn tìm"
            aria-label="Cài đặt thú cưng"
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition ${
              settingsOpen
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          {(controlsOpen || settingsOpen) && (
            <>
              <button
                type="button"
                data-pet-control="true"
                data-testid="floating-pet-reset-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleResetCorner}
                title="Đưa thú cưng về góc mặc định"
                aria-label="Đưa thú cưng về góc mặc định"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-pet-control="true"
                data-testid="floating-pet-hide-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleHidePet}
                title="Ẩn thú cưng"
                aria-label="Ẩn thú cưng"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-rose-50 hover:text-rose-700"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Bảng cài đặt thú cưng & trò trốn tìm */}
      {settingsOpen && !isDragging && !isDenseWorkbench && !isOverContent && !isGearOverContent && (
        <div
          data-pet-control="true"
          data-testid="floating-pet-settings-panel"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`absolute z-50 w-60 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3 text-left text-xs text-slate-800 shadow-2xl ${settingsPlacement}`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="min-w-0">
              <div className="truncate font-extrabold text-slate-900">
                {equippedPet.petName}
              </div>
              {ownerNickname && (
                <div className="truncate text-[10px] font-bold text-amber-700">
                  Chủ nhân: {ownerNickname}
                </div>
              )}
              <div className="text-[10px] font-semibold text-slate-500">
                Cảm xúc: {emotionLabel} · Tìm thấy: {foundCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Đóng cài đặt thú cưng"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 space-y-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700">
                  Pet tự di chuyển ({flyingSpecies ? "Bay" : "Đi bộ"})
                </span>
                <span
                  className={`font-bold ${
                    autoRoam ? "text-emerald-700" : "text-slate-500"
                  }`}
                >
                  {autoRoam ? "Đang bật" : "Đứng yên"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-testid="floating-pet-mode-roam"
                  onClick={() => handleSetAutoRoamMode(true)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    autoRoam
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Đi dạo
                </button>
                <button
                  type="button"
                  data-testid="floating-pet-mode-stay"
                  onClick={() => handleSetAutoRoamMode(false)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    !autoRoam
                      ? "bg-blue-600 text-white shadow-xs"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Đứng yên
                </button>
                <button
                  type="button"
                  data-testid="floating-pet-mode-hide"
                  onClick={handleHidePet}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                >
                  Ẩn pet
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <span className="font-semibold text-slate-700">
                Trò chơi trốn tìm
              </span>
              <button
                type="button"
                data-testid="floating-pet-hideseek-toggle"
                onClick={handleToggleHideAndSeekSetting}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                  hideAndSeekEnabled
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {hideAndSeekEnabled ? "Đang bật" : "Đã tắt"}
              </button>
            </div>

            <button
              type="button"
              data-testid="floating-pet-play-hideseek-btn"
              disabled={!hideAndSeekEnabled || isTimedExamPage}
              onClick={handleStartHideAndSeek}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {isTimedExamPage
                  ? "Tạm khóa khi đang thi"
                  : "Chơi trốn tìm ngay"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleResetCorner}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Gọi pet về góc mặc định</span>
            </button>
          </div>
        </div>
      )}
    </div>

    {/* Nút bánh răng thu nhỏ, neo sát mép an toàn ngoài cùng khi ở trang Admin/GV/bảng dày hoặc cuộn đè nội dung */}
    {!isDragging && (dockGearToSafeCorner || isDenseWorkbench || isOverContent || isGearOverContent) && (
      <div
        data-pet-control="true"
        data-pet-gear-docked="true"
        className={`no-print fixed left-1 z-[32] flex flex-col items-start gap-1.5 ${
          isModalOpen ? "pointer-events-none opacity-0" : "pointer-events-auto"
        } ${
          allowBottomNav
            ? "bottom-[calc(4.4rem+env(safe-area-inset-bottom,0px))] lg:bottom-1"
            : "bottom-1"
        }`}
      >
        {settingsOpen && (
          <div
            data-pet-control="true"
            data-testid="floating-pet-settings-panel"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="w-60 max-w-[calc(100vw-20px)] rounded-2xl border border-slate-200 bg-white p-3 text-left text-xs text-slate-800 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="min-w-0">
                <div className="truncate font-extrabold text-slate-900">
                  {equippedPet.petName}
                </div>
                <div className="text-[10px] font-semibold text-slate-500">
                  Cảm xúc: {emotionLabel} · Tìm thấy: {foundCount}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Đóng cài đặt thú cưng"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2.5 space-y-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">
                    Pet tự di chuyển ({flyingSpecies ? "Bay" : "Đi bộ"})
                  </span>
                  <span className={`font-bold ${autoRoam ? "text-emerald-700" : "text-slate-500"}`}>
                    {autoRoam ? "Đang bật" : "Đứng yên"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    data-testid="floating-pet-mode-roam"
                    onClick={() => handleSetAutoRoamMode(true)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                      autoRoam
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Đi dạo
                  </button>
                  <button
                    type="button"
                    data-testid="floating-pet-mode-stay"
                    onClick={() => handleSetAutoRoamMode(false)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                      !autoRoam
                        ? "bg-blue-600 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Đứng yên
                  </button>
                  <button
                    type="button"
                    data-testid="floating-pet-mode-hide"
                    onClick={handleHidePet}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    Ẩn pet
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <span className="font-semibold text-slate-700">
                  Trò chơi trốn tìm
                </span>
                <button
                  type="button"
                  data-testid="floating-pet-hideseek-toggle"
                  onClick={handleToggleHideAndSeekSetting}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                    hideAndSeekEnabled
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {hideAndSeekEnabled ? "Đang bật" : "Đã tắt"}
                </button>
              </div>
              <button
                type="button"
                data-testid="floating-pet-play-hideseek-btn"
                disabled={!hideAndSeekEnabled || isTimedExamPage}
                onClick={handleStartHideAndSeek}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {isTimedExamPage
                    ? "Tạm khóa khi đang thi"
                    : "Chơi trốn tìm ngay"}
                </span>
              </button>
              <button
                type="button"
                onClick={handleResetCorner}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Gọi pet về góc mặc định</span>
              </button>
            </div>
          </div>
        )}
        <div
          data-pet-control="true"
          className={`flex items-center gap-0.5 rounded-full border border-slate-300/80 bg-white/90 p-0.5 shadow-sm backdrop-blur-xs transition-opacity duration-150 ${
            isGearOverContent && !settingsOpen && !controlsOpen
              ? "opacity-30 hover:opacity-100 focus-within:opacity-100"
              : settingsOpen || controlsOpen
              ? "opacity-100"
              : "opacity-60 hover:opacity-100 focus-within:opacity-100"
          }`}
        >
          <button
            type="button"
            data-pet-control="true"
            data-testid="floating-pet-settings-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setSettingsOpen((prev) => !prev);
            }}
            title="Cài đặt thú cưng & Trò trốn tìm"
            aria-label="Cài đặt thú cưng"
            className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition ${
              settingsOpen
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
            }`}
          >
            <Settings className="h-3 w-3" />
          </button>
          {settingsOpen && (
            <>
              <button
                type="button"
                data-pet-control="true"
                data-testid="floating-pet-reset-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleResetCorner}
                title="Đưa thú cưng về góc mặc định"
                aria-label="Đưa thú cưng về góc mặc định"
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
              <button
                type="button"
                data-pet-control="true"
                data-testid="floating-pet-hide-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleHidePet}
                title="Ẩn thú cưng"
                aria-label="Ẩn thú cưng"
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-rose-50 hover:text-rose-700"
              >
                <EyeOff className="h-3 w-3" />
              </button>
            </>
          )}
        </div>
      </div>
    )}
    </>
  );
}
