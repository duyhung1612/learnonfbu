"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Gender, Role } from "@prisma/client";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  Save,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import {
  getInitials,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
  validateRealVietnameseFullName,
} from "@/lib/auth/password";
import { validateBuyerEmailField } from "@/lib/class-materials";
import {
  FBU_MAJOR_OPTIONS,
  normalizeAdminMajorInput,
  validateOptionalZaloPhone,
} from "@/lib/admin-user-shared";
import type {
  ProfileClassMembershipItem,
  ProfileClassRecentAttemptsGroup,
  ProfileRecentAttemptItem,
} from "@/lib/student-profile-summary";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { STREAK_MILESTONES } from "@/lib/gamification-constants";
import { dispatchPetEquippedChange } from "@/lib/pet-events";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_MILESTONE_META,
  AVATAR_PROFILE_BG_STYLES,
  AVATAR_RARITY_META,
  AVATAR_SEASON_META,
  AVATAR_SHOP_CATALOG,
  AVATAR_SLOT_LABELS,
  AvatarShopItem,
  AvatarSlot,
  EquippedCharacter,
  ItemRarity,
  MilestoneKey,
  MilestoneProgress,
  PREMIUM_DEFAULT_PROFILE_BG,
  PREMIUM_WELCOME_BONUS_COINS,
  SeasonKey,
  getSeasonalPremiumFrameMeta,
  isSeasonActive,
  resolveEffectiveEquippedCharacter,
} from "@/lib/avatar-shop";
import {
  AvatarCharacter,
  AvatarItemPreview,
  StyledUserName,
} from "./AvatarCharacter";
import { StudentNickname } from "./StudentNickname";
import {
  checkNicknameCooldown,
  NICKNAME_COLORS,
  NICKNAME_ICONS,
  NICKNAME_MAX_LENGTH,
  sanitizeNicknameColor,
  sanitizeNicknameIcon,
  validateStudentNickname,
  type NicknameColorKey,
  type NicknameIconKey,
} from "@/lib/nickname";
import { MultiColorPremiumCrown, PremiumBadge } from "./PremiumBadge";
import { AnimatedModal, StaggerCard, UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { ProfileSloganControl } from "./ProfileSloganControl";
import { useToast } from "./ToastProvider";
import type { UserSloganSettingsBundle } from "@/lib/slogans";

interface ShopState {
  studyEarnedCoins?: number;
  premiumBonusCoins?: number;
  adminBonusCoins?: number;
  totalEarnedCoins: number;
  spentCoins: number;
  availableCoins: number;
  staffFreeUnlock?: boolean;
  isPremium?: boolean;
  gender: Gender;
  equippedCharacter: EquippedCharacter;
  unlockedKeys: string[];
  purchaseSources?: Record<
    string,
    { source: "PURCHASED" | "GRANTED"; pricePaid: number }
  >;
  activeSeasons?: SeasonKey[];
  milestones?: Record<MilestoneKey, MilestoneProgress>;
  catalog: AvatarShopItem[];
}

interface ProfileProps {
  user: {
    id: string;
    fullName: string;
    username: string;
    email?: string | null;
    phone?: string | null;
    major?: string | null;
    profileVerifiedVersion?: number;
    profileVerifiedAt?: string | null;
    profileCheckEnabled?: boolean;
    profileCheckVersion?: number;
    needsProfileCheck?: boolean;
    reduceMotion?: boolean;
    emailNotificationsEnabled?: boolean;
    showOnLeaderboard?: boolean;
    nickname?: string | null;
    nicknameUpdatedAt?: string | null;
    nicknameColor?: string | null;
    nicknameSparkle?: boolean;
    nicknameIcon?: string | null;
    preferredShuffleQuestions?: boolean;
    preferredShuffleChoices?: boolean;
    role: Role;
    isPremium?: boolean;
    premiumGrantedAt?: string | null;
    premiumExpiresAt?: string | null;
    premiumSystemEnabled?: boolean;
    gender: Gender;
    avatarUrl: string | null;
    currentStreak: number;
    longestStreak: number;
    createdAt?: string;
    approvedAt?: string | null;
    classes: string[];
    currentClasses?: ProfileClassMembershipItem[];
    englishClasses?: ProfileClassMembershipItem[];
  };
  initialShop: ShopState;
  initialSloganSettings: UserSloganSettingsBundle;
  managedExamsCount?: number;
  progress: {
    todayDiligencePoints: number;
    totalDiligencePoints: number;
    completedAttemptsCount: number;
    completedExamsCount?: number;
    assignedExamsCount?: number;
    todayAttemptsUsed?: number;
    todayExamsAttemptedCount?: number;
    dailyLimitPerExam?: number;
    averageScore?: number | null;
    scoredAttemptsCount?: number;
  };
  myRank: number | null;
  awards: Array<{
    id: string;
    monthKey: string;
    rank: number;
    diligencePoints: number;
    bonusPoints: number;
  }>;
  recentAttempts: Array<{
    id: string;
    examId: string;
    examTitle: string;
    language: string;
    submittedAt: string | null;
    score: number | null;
    waitingEssayFinalization: boolean;
    classIds?: string[];
  }>;
  recentAttemptsByClass?: ProfileClassRecentAttemptsGroup[];
}

type SlotFilter = "ALL" | AvatarSlot;

const SLOT_ORDER: AvatarSlot[] = [
  "hat",
  "hair",
  "face",
  "outfit",
  "shoes",
  "pet",
  "frame",
  "nameEffect",
  "profileBg",
];

const SLOT_META: Record<AvatarSlot, { shortLabel: string; emoji: string }> = {
  hat: { shortLabel: "Mũ & Vương miện", emoji: "👑" },
  hair: { shortLabel: "Kiểu tóc", emoji: "💇" },
  face: { shortLabel: "Khuôn mặt", emoji: "😎" },
  outfit: { shortLabel: "Trang phục", emoji: "👕" },
  shoes: { shortLabel: "Giày", emoji: "👟" },
  pet: { shortLabel: "Thú cưng", emoji: "🐾" },
  frame: { shortLabel: "Khung avatar", emoji: "🖼️" },
  nameEffect: { shortLabel: "Hiệu ứng tên", emoji: "✨" },
  profileBg: { shortLabel: "Nền hồ sơ", emoji: "🌄" },
};

const RARITY_FILTER_OPTIONS: Array<{
  key: "ALL" | ItemRarity;
  label: string;
}> = [
  { key: "ALL", label: "Độ hiếm: Tất cả" },
  { key: "COMMON", label: "Thường" },
  { key: "FINE", label: "Đẹp" },
  { key: "RARE", label: "Hiếm" },
  { key: "MYTHIC", label: "Cực hiếm" },
];

const RARITY_SORT_RANK: Record<ItemRarity, number> = {
  COMMON: 0,
  FINE: 1,
  RARE: 2,
  MYTHIC: 3,
};

const SLOT_SORT_RANK: Record<AvatarSlot, number> = Object.fromEntries(
  SLOT_ORDER.map((slot, index) => [slot, index])
) as Record<AvatarSlot, number>;

const SEASON_ORDER: SeasonKey[] = [
  "CHRISTMAS",
  "TET",
  "HALLOWEEN",
  "BACK_TO_SCHOOL",
];

export function StudentProfileClient(props: ProfileProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast, dismissToastByKey } = useToast();
  const isStudent = props.user.role === "STUDENT";
  const personalInfoRef = useRef<HTMLDivElement | null>(null);
  const displaySettingsRef = useRef<HTMLElement | null>(null);
  const sloganSectionRef = useRef<HTMLDivElement | null>(null);
  const shopSectionRef = useRef<HTMLElement | null>(null);
  const shopItemsScrollRef = useRef<HTMLDivElement | null>(null);
  const mssvWrapRef = useRef<HTMLDivElement | null>(null);
  const [isPasswordFlipped, setIsPasswordFlipped] = useState(false);
  const [hasFlippedOnce, setHasFlippedOnce] = useState(false);
  const [showPremiumInfo, setShowPremiumInfo] = useState(false);
  const [selectedHistoryClassKey, setSelectedHistoryClassKey] = useState<
    string | null
  >(null);
  const [mssvHover, setMssvHover] = useState(false);
  const [mssvTooltipOpen, setMssvTooltipOpen] = useState(false);

  const activeCheckVersion = Math.max(1, props.user.profileCheckVersion ?? 1);
  const [reviewCompletedLocal, setReviewCompletedLocal] = useState(false);
  const [justConfirmedReview, setJustConfirmedReview] = useState(false);
  const [confirmingReview, setConfirmingReview] = useState(false);
  const [highlightPersonalInfo, setHighlightPersonalInfo] = useState(false);
  const needsProfileCheck = Boolean(
    props.user.needsProfileCheck && !reviewCompletedLocal
  );

  const initialMajor = normalizeAdminMajorInput(props.user.major) || "";
  const isStandardMajor = FBU_MAJOR_OPTIONS.some((opt) => opt === initialMajor);

  const [fullName, setFullName] = useState(props.user.fullName);
  const username = props.user.username;
  const [email, setEmail] = useState(props.user.email || "");
  const [phone, setPhone] = useState(props.user.phone || "");
  const [major, setMajor] = useState<string>(initialMajor);
  const [nickname, setNickname] = useState<string>(props.user.nickname || "");
  const [nicknameUpdatedAt, setNicknameUpdatedAt] = useState<string | null>(
    props.user.nicknameUpdatedAt ?? null
  );
  const [nicknameColor, setNicknameColor] = useState<NicknameColorKey>(
    sanitizeNicknameColor(props.user.nicknameColor)
  );
  const [nicknameSparkle, setNicknameSparkle] = useState<boolean>(
    Boolean(props.user.nicknameSparkle)
  );
  const [nicknameIcon, setNicknameIcon] = useState<NicknameIconKey>(
    sanitizeNicknameIcon(props.user.nicknameIcon)
  );
  const [savedPersonalSnapshot, setSavedPersonalSnapshot] = useState({
    fullName: props.user.fullName,
    email: props.user.email || "",
    phone: props.user.phone || "",
    major: initialMajor,
    nickname: props.user.nickname || "",
    nicknameColor: sanitizeNicknameColor(props.user.nicknameColor),
    nicknameSparkle: Boolean(props.user.nicknameSparkle),
    nicknameIcon: sanitizeNicknameIcon(props.user.nicknameIcon),
    avatarUrl: props.user.avatarUrl,
  });
  const [reduceMotion, setReduceMotion] = useState(
    Boolean(props.user.reduceMotion)
  );
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState<boolean>(
    props.user.emailNotificationsEnabled ?? true
  );
  const [showOnLeaderboard, setShowOnLeaderboard] = useState<boolean>(
    props.user.showOnLeaderboard ?? true
  );
  const [togglingMotion, setTogglingMotion] = useState(false);
  const [motionSaveState, setMotionSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [motionSaveError, setMotionSaveError] = useState<string | null>(null);
  const [togglingEmailNotify, setTogglingEmailNotify] = useState(false);
  const [emailNotifySaveState, setEmailNotifySaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [emailNotifySaveError, setEmailNotifySaveError] = useState<
    string | null
  >(null);
  const [togglingLeaderboardVis, setTogglingLeaderboardVis] = useState(false);
  const [leaderboardVisSaveState, setLeaderboardVisSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [leaderboardVisSaveError, setLeaderboardVisSaveError] = useState<
    string | null
  >(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(props.user.avatarUrl);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    phone?: string;
    major?: string;
    nickname?: string;
  }>({});
  const [passwordErrors, setPasswordErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmNewPassword?: string;
  }>({});
  const [saveFeedback, setSaveFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const majorSelectOptions = useMemo(() => {
    const base = [
      { value: "", label: "-- Chưa chọn ngành học (không bắt buộc) --" },
      ...FBU_MAJOR_OPTIONS.map((m) => ({ value: m, label: m })),
    ];
    if (savedPersonalSnapshot.major && !FBU_MAJOR_OPTIONS.some((m) => m === savedPersonalSnapshot.major)) {
      base.push({
        value: savedPersonalSnapshot.major,
        label: `${savedPersonalSnapshot.major} (hiện tại)`,
      });
    } else if (initialMajor && !isStandardMajor && !base.some((o) => o.value === initialMajor)) {
      base.push({ value: initialMajor, label: `${initialMajor} (hiện tại)` });
    }
    return base;
  }, [initialMajor, isStandardMajor, savedPersonalSnapshot.major]);

  const hasUnsavedAvatarChange =
    (avatarUrl || null) !== (savedPersonalSnapshot.avatarUrl || null);

  const hasUnsavedPersonalChanges =
    fullName.trim() !== savedPersonalSnapshot.fullName.trim() ||
    email.trim().toLowerCase() !== savedPersonalSnapshot.email.trim().toLowerCase() ||
    phone.trim() !== savedPersonalSnapshot.phone.trim() ||
    major.trim() !== savedPersonalSnapshot.major.trim() ||
    nickname.trim() !== savedPersonalSnapshot.nickname.trim() ||
    nicknameColor !== savedPersonalSnapshot.nicknameColor ||
    nicknameSparkle !== savedPersonalSnapshot.nicknameSparkle ||
    nicknameIcon !== savedPersonalSnapshot.nicknameIcon ||
    hasUnsavedAvatarChange;

  const hasPasswordInput =
    currentPassword.length > 0 ||
    newPassword.length > 0 ||
    confirmNewPassword.length > 0;

  const homeReturnHref =
    props.user.role === "ADMIN"
      ? "/admin"
      : props.user.role === "TEACHER"
      ? "/teacher"
      : "/student";
  const homeReturnLabel =
    props.user.role === "ADMIN"
      ? "Về trang quản trị"
      : props.user.role === "TEACHER"
      ? "Về trang giảng viên"
      : "Về trang chủ học tập";

  const [shop, setShop] = useState<ShopState>(props.initialShop);
  const [activeSlot, setActiveSlot] = useState<SlotFilter>("hat");
  const [rarityFilter, setRarityFilter] = useState<"ALL" | ItemRarity>("ALL");
  const [seasonFilter, setSeasonFilter] = useState<"ALL" | SeasonKey>("ALL");
  const [onlyMyItems, setOnlyMyItems] = useState(false);
  const [onlyPremiumItems, setOnlyPremiumItems] = useState(false);
  const [confirmBuyItem, setConfirmBuyItem] = useState<AvatarShopItem | null>(
    null
  );
  const [previewOverrides, setPreviewOverrides] = useState<
    Partial<EquippedCharacter>
  >({});
  const [shopBusyKey, setShopBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (!mssvTooltipOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (mssvWrapRef.current && !mssvWrapRef.current.contains(e.target as Node)) {
        setMssvTooltipOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleOutside);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
    };
  }, [mssvTooltipOpen]);

  useEffect(() => {
    const syncTabFromHash = () => {
      if (typeof window === "undefined") return;
      const hash = window.location.hash;
      const wantsReview =
        searchParams.get("review") === "1" ||
        hash === "#personal-info-section" ||
        hash === "#profile-settings" ||
        Boolean(props.user.needsProfileCheck && !reviewCompletedLocal);
      if (wantsReview) {
        setIsPasswordFlipped(false);
        setHighlightPersonalInfo(true);
        window.setTimeout(() => {
          personalInfoRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      } else if (hash === "#display-settings-section") {
        window.setTimeout(() => {
          displaySettingsRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      } else if (hash === "#my-slogan-section") {
        window.setTimeout(() => {
          sloganSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      } else if (searchParams.get("highlight") === "premium") {
        setShowPremiumInfo(true);
        window.setTimeout(() => {
          const el =
            document.getElementById("profile-premium-info-panel") ||
            personalInfoRef.current;
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("fbu-notif-highlight");
            window.setTimeout(
              () => el.classList.remove("fbu-notif-highlight"),
              4000
            );
          }
        }, 160);
      } else if (searchParams.get("highlight") === "coins") {
        window.setTimeout(() => {
          const el = shopSectionRef.current;
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
            el.classList.add("fbu-notif-highlight");
            window.setTimeout(
              () => el.classList.remove("fbu-notif-highlight"),
              4000
            );
          }
        }, 160);
      } else if (searchParams.get("filter") === "premium") {
        setOnlyPremiumItems(true);
        setOnlyMyItems(false);
        setActiveSlot("ALL");
        setRarityFilter("ALL");
        setSeasonFilter("ALL");
        window.setTimeout(() => {
          shopSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      } else if (hash === "#avatar-shop-section") {
        window.setTimeout(() => {
          shopSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      } else if (hash === "#security-section") {
        setIsPasswordFlipped(true);
        window.setTimeout(() => {
          personalInfoRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      }
    };
    syncTabFromHash();
    window.addEventListener("hashchange", syncTabFromHash);
    return () => {
      window.removeEventListener("hashchange", syncTabFromHash);
    };
  }, [searchParams, props.user.needsProfileCheck, reviewCompletedLocal]);

  useEffect(() => {
    shopItemsScrollRef.current?.scrollTo({ top: 0 });
  }, [activeSlot, rarityFilter, seasonFilter, onlyMyItems, onlyPremiumItems]);

  async function handleAvatarUpload(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Vui lòng chọn file ảnh (JPG, PNG, WebP).", "err");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast("Ảnh đại diện quá lớn (tối đa 8 MB).", "err");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      showToast("Không thể đọc file ảnh đã chọn.", "err");
    };
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => {
        showToast("File ảnh bị lỗi hoặc không được hỗ trợ.", "err");
      };
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setAvatarUrl(canvas.toDataURL("image/jpeg", 0.82));
          setSaveFeedback(null);
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  async function handleToggleReduceMotion() {
    if (togglingMotion) return;
    const nextValue = !reduceMotion;
    const applyDomAndNotify = (val: boolean) => {
      if (typeof document !== "undefined") {
        if (val) {
          document.documentElement.dataset.reduceMotion = "true";
        } else {
          delete document.documentElement.dataset.reduceMotion;
        }
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fbu-motion-change", {
            detail: { reduceMotion: val },
          })
        );
      }
    };

    setReduceMotion(nextValue);
    applyDomAndNotify(nextValue);
    setTogglingMotion(true);
    setMotionSaveState("saving");
    setMotionSaveError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reduceMotion: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể đổi chế độ hiệu ứng.";
        setReduceMotion(!nextValue);
        applyDomAndNotify(!nextValue);
        setMotionSaveState("error");
        setMotionSaveError(errMsg);
        showToast(errMsg, "err");
        return;
      }
      setMotionSaveState("saved");
      showToast(
        nextValue
          ? "Đã tắt hiệu ứng chuyển động cho riêng tài khoản này."
          : "Đã bật lại hiệu ứng chuyển động cho tài khoản này.",
        "ok"
      );
    } catch {
      const errMsg = "Lỗi kết nối máy chủ.";
      setReduceMotion(!nextValue);
      applyDomAndNotify(!nextValue);
      setMotionSaveState("error");
      setMotionSaveError(errMsg);
      showToast(errMsg, "err");
    } finally {
      setTogglingMotion(false);
    }
  }

  async function handleToggleEmailNotifications() {
    if (togglingEmailNotify) return;
    const nextValue = !emailNotificationsEnabled;
    setEmailNotificationsEnabled(nextValue);
    setTogglingEmailNotify(true);
    setEmailNotifySaveState("saving");
    setEmailNotifySaveError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailNotificationsEnabled: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể cập nhật thông báo Gmail.";
        setEmailNotificationsEnabled(!nextValue);
        setEmailNotifySaveState("error");
        setEmailNotifySaveError(errMsg);
        showToast(errMsg, "err");
        return;
      }
      const msgText = nextValue
        ? "Đã bật nhận thông báo tự động qua Gmail."
        : "Đã tắt thông báo tự động qua Gmail (email cấp lại mật khẩu vẫn hoạt động khi bạn yêu cầu).";
      setEmailNotifySaveState("saved");
      showToast(msgText, "ok");
    } catch {
      const errMsg = "Lỗi kết nối máy chủ.";
      setEmailNotificationsEnabled(!nextValue);
      setEmailNotifySaveState("error");
      setEmailNotifySaveError(errMsg);
      showToast(errMsg, "err");
    } finally {
      setTogglingEmailNotify(false);
    }
  }

  async function handleToggleLeaderboardVisibility() {
    if (togglingLeaderboardVis) return;
    const nextValue = !showOnLeaderboard;
    setShowOnLeaderboard(nextValue);
    setTogglingLeaderboardVis(true);
    setLeaderboardVisSaveState("saving");
    setLeaderboardVisSaveError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ showOnLeaderboard: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg =
          data.error || "Không thể cập nhật tùy chọn Bảng Phong Thần.";
        setShowOnLeaderboard(!nextValue);
        setLeaderboardVisSaveState("error");
        setLeaderboardVisSaveError(errMsg);
        showToast(errMsg, "err");
        return;
      }
      setLeaderboardVisSaveState("saved");
      showToast(
        nextValue
          ? "Đã bật hiển thị tên của bạn trên Bảng Phong Thần công khai."
          : "Đã ẩn tên của bạn khỏi Bảng Phong Thần công khai. Bạn vẫn xem được hạng và điểm của mình tại Hồ sơ & Tiến độ.",
        "ok"
      );
    } catch {
      const errMsg = "Lỗi kết nối máy chủ.";
      setShowOnLeaderboard(!nextValue);
      setLeaderboardVisSaveState("error");
      setLeaderboardVisSaveError(errMsg);
      showToast(errMsg, "err");
    } finally {
      setTogglingLeaderboardVis(false);
    }
  }

  function markReviewDoneClient(version?: number) {
    setReviewCompletedLocal(true);
    setJustConfirmedReview(true);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("fbu-profile-review-completed", {
          detail: { version: version ?? activeCheckVersion },
        })
      );
    }
  }

  async function handleConfirmInfoCorrect() {
    if (confirmingReview || saving) return;
    setSaveFeedback(null);
    setFieldErrors({});

    if (hasUnsavedPersonalChanges) {
      const msg =
        'Bạn vừa chỉnh sửa thông tin chưa lưu. Vui lòng bấm "Lưu thông tin" để lưu thay đổi mới.';
      setSaveFeedback({ type: "err", text: msg });
      showToast(msg, "warn");
      return;
    }

    setConfirmingReview(true);
    try {
      const res = await fetch("/api/profile/confirm-review", {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể xác nhận thông tin lúc này.";
        setSaveFeedback({ type: "err", text: errMsg });
        showToast(errMsg, "err");
        return;
      }
      markReviewDoneClient(data.profileVerifiedVersion);
      const okMsg =
        data.message ||
        "Đã xác nhận thông tin cá nhân của bạn! Bạn có thể quay về học tập bình thường.";
      setSaveFeedback({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const errMsg = "Lỗi kết nối khi xác nhận thông tin.";
      setSaveFeedback({ type: "err", text: errMsg });
      showToast(errMsg, "err");
    } finally {
      setConfirmingReview(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || confirmingReview) return;
    setSaveFeedback(null);

    const nextErrors: typeof fieldErrors = {};
    const nameErr = validateRealVietnameseFullName(fullName);
    if (nameErr) nextErrors.fullName = nameErr;

    const trimmedEmail = email.trim();
    if (trimmedEmail) {
      const emailErr = validateBuyerEmailField(trimmedEmail);
      if (emailErr) nextErrors.email = emailErr;
    }

    const phoneRes = validateOptionalZaloPhone(phone);
    if (!phoneRes.ok) {
      nextErrors.phone =
        phoneRes.error ||
        "SĐT Zalo phải gồm đúng 10 chữ số, bắt đầu bằng 0 (VD: 0356458178).";
    }

    const nickCheck = validateStudentNickname(nickname);
    if (!nickCheck.ok) {
      nextErrors.nickname = nickCheck.error || "Biệt danh chưa hợp lệ.";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstErr =
        Object.values(nextErrors)[0] || "Vui lòng kiểm tra lại thông tin.";
      setSaveFeedback({ type: "err", text: firstErr });
      showToast(firstErr, "err");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email: trimmedEmail,
          phone: phoneRes.value,
          major: major.trim() || null,
          nickname: nickCheck.value,
          ...(isPremium || !isStudent
            ? {
                nicknameColor,
                nicknameSparkle,
                nicknameIcon,
              }
            : {}),
          markProfileVerified: true,
          avatarUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể lưu hồ sơ.";
        if (
          data.field === "email" ||
          data.field === "phone" ||
          data.field === "fullName" ||
          data.field === "major" ||
          data.field === "nickname"
        ) {
          setFieldErrors({ [data.field]: errMsg });
        }
        setSaveFeedback({ type: "err", text: errMsg });
        showToast(errMsg, "err");
        return;
      }
      const nextName =
        typeof data.user?.fullName === "string" ? data.user.fullName : fullName;
      const nextMail = data.user?.email || "";
      const nextPhoneVal = data.user?.phone || "";
      const nextMajorVal = data.user?.major || "";
      const nextNickVal = data.user?.nickname || "";
      const nextNickUpdatedAt =
        data.user && "nicknameUpdatedAt" in data.user
          ? (data.user.nicknameUpdatedAt as string | null)
          : nicknameUpdatedAt;
      const nextNickColor = sanitizeNicknameColor(
        data.user?.nicknameColor ?? nicknameColor
      );
      const nextNickSparkle = Boolean(
        data.user?.nicknameSparkle ?? nicknameSparkle
      );
      const nextNickIcon = sanitizeNicknameIcon(
        data.user?.nicknameIcon ?? nicknameIcon
      );
      const nextAvatarVal =
        data.user && "avatarUrl" in data.user
          ? (data.user.avatarUrl as string | null)
          : avatarUrl;
      setFullName(nextName);
      setEmail(nextMail);
      setPhone(nextPhoneVal);
      setMajor(nextMajorVal);
      setNickname(nextNickVal);
      setNicknameUpdatedAt(nextNickUpdatedAt);
      setNicknameColor(nextNickColor);
      setNicknameSparkle(nextNickSparkle);
      setNicknameIcon(nextNickIcon);
      setAvatarUrl(nextAvatarVal);
      setSavedPersonalSnapshot({
        fullName: nextName,
        email: nextMail,
        phone: nextPhoneVal,
        major: nextMajorVal,
        nickname: nextNickVal,
        nicknameColor: nextNickColor,
        nicknameSparkle: nextNickSparkle,
        nicknameIcon: nextNickIcon,
        avatarUrl: nextAvatarVal,
      });
      setFieldErrors({});
      markReviewDoneClient(data.user?.profileVerifiedVersion);
      const okMsg = data.message || "Đã lưu thông tin cá nhân thành công!";
      setSaveFeedback({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      router.refresh();
    } catch {
      const errMsg = "Lỗi kết nối khi lưu thông tin.";
      setSaveFeedback({ type: "err", text: errMsg });
      showToast(errMsg, "err");
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordFeedback(null);

    const nextErrors: typeof passwordErrors = {};
    const trimmedNewPw = newPassword.trim();
    const trimmedConfirmPw = confirmNewPassword.trim();

    if (!currentPassword) {
      nextErrors.currentPassword = "Vui lòng nhập mật khẩu hiện tại.";
    }
    if (!trimmedNewPw) {
      nextErrors.newPassword = "Vui lòng nhập mật khẩu mới.";
    } else if (!isStrongPassword(trimmedNewPw)) {
      nextErrors.newPassword = STRONG_PASSWORD_MESSAGE;
    } else if (currentPassword && trimmedNewPw === currentPassword) {
      nextErrors.newPassword = "Mật khẩu mới phải khác mật khẩu hiện tại.";
    }
    if (!trimmedConfirmPw) {
      nextErrors.confirmNewPassword = "Vui lòng nhập lại mật khẩu mới.";
    } else if (trimmedConfirmPw !== trimmedNewPw) {
      nextErrors.confirmNewPassword = "Xác nhận mật khẩu mới chưa khớp.";
    }

    setPasswordErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstErr =
        Object.values(nextErrors)[0] || "Vui lòng kiểm tra lại mật khẩu.";
      setPasswordFeedback({ type: "err", text: firstErr });
      showToast(firstErr, "err");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword: trimmedNewPw,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || "Không thể đổi mật khẩu lúc này.";
        if (
          data.field === "currentPassword" ||
          data.field === "newPassword"
        ) {
          setPasswordErrors({ [data.field]: errMsg });
        }
        setPasswordFeedback({ type: "err", text: errMsg });
        showToast(errMsg, "err");
        return;
      }

      setPasswordErrors({});
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      const okMsg =
        "Đã đổi mật khẩu thành công! Phiên đăng nhập hiện tại vẫn được giữ an toàn.";
      setPasswordFeedback({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const errMsg = "Lỗi kết nối khi đổi mật khẩu.";
      setPasswordFeedback({ type: "err", text: errMsg });
      showToast(errMsg, "err");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleShopAction(
    payload:
      | { action: "BUY"; itemKey: string }
      | { action: "EQUIP"; itemKey: string }
      | { action: "SET_GENDER"; gender: Gender }
  ) {
    if (shopBusyKey) return;
    const busyToken =
      payload.action === "SET_GENDER" ? `GENDER_${payload.gender}` : payload.itemKey;
    setShopBusyKey(busyToken);
    try {
      const res = await fetch("/api/avatar/shop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể thực hiện thao tác cửa hàng.", "err");
        return;
      }
      const nextCatalog: AvatarShopItem[] = Array.isArray(data.catalog)
        ? (data.catalog as AvatarShopItem[])
        : AVATAR_SHOP_CATALOG;
      setShop({
        studyEarnedCoins: data.studyEarnedCoins,
        premiumBonusCoins: data.premiumBonusCoins,
        adminBonusCoins: data.adminBonusCoins,
        totalEarnedCoins: data.totalEarnedCoins,
        spentCoins: data.spentCoins,
        availableCoins: data.availableCoins,
        staffFreeUnlock: Boolean(data.staffFreeUnlock),
        isPremium: Boolean(data.isPremium ?? props.user.isPremium),
        gender: data.gender,
        equippedCharacter: data.equippedCharacter,
        unlockedKeys: data.unlockedKeys,
        purchaseSources: data.purchaseSources,
        activeSeasons: data.activeSeasons,
        milestones: data.milestones,
        catalog: nextCatalog,
      });
      if (payload.action === "BUY" || payload.action === "EQUIP") {
        const matched = nextCatalog.find((i) => i.key === payload.itemKey);
        if (matched) {
          setPreviewOverrides((prev) => {
            if (!(matched.slot in prev)) return prev;
            const next = { ...prev };
            delete next[matched.slot];
            if (Object.keys(next).length === 0) {
              dismissToastByKey("avatar-preview");
            }
            return next;
          });
        }
        const nextIsPremium = Boolean(
          data.isPremium ?? props.user.isPremium
        );
        const nextEffective = resolveEffectiveEquippedCharacter(
          data.equippedCharacter,
          data.gender === "FEMALE" ? "FEMALE" : "MALE",
          {
            allowPremiumItems:
              nextIsPremium || !isStudent || Boolean(data.staffFreeUnlock),
            unlockedKeys:
              !isStudent || Boolean(data.staffFreeUnlock)
                ? undefined
                : data.unlockedKeys,
          }
        );
        const nextPetItem =
          nextEffective.pet !== "pet_none"
            ? AVATAR_ITEM_BY_KEY.get(nextEffective.pet) ?? null
            : null;
        dispatchPetEquippedChange({
          petKey: nextPetItem?.key ?? "pet_none",
          petName: nextPetItem?.name ?? "Thú cưng",
          isPremiumPet: Boolean(nextPetItem?.premiumOnly),
        });
      }
      if (payload.action === "BUY") {
        setConfirmBuyItem(null);
      }
      showToast(data.message || "Đã cập nhật nhân vật!", "ok");
    } catch {
      showToast("Lỗi kết nối cửa hàng nhân vật.", "err");
    } finally {
      setShopBusyKey(null);
    }
  }

  const fullCatalog = shop.catalog || AVATAR_SHOP_CATALOG;
  const activeSeasonSet = new Set<SeasonKey>(
    shop.activeSeasons ??
      SEASON_ORDER.filter((s) => isSeasonActive(s))
  );
  const isStaffFreeShop = !isStudent || Boolean(shop.staffFreeUnlock);
  const isPremium = Boolean(
    props.user.premiumSystemEnabled !== false &&
      (props.user.isPremium || shop.isPremium)
  );
  const unlockedKeySet = new Set(shop.unlockedKeys);
  const purchaseSourceMap = shop.purchaseSources || {};
  const verifiedUnlockedKeys = isStaffFreeShop
    ? undefined
    : fullCatalog
        .filter((item) => {
          if (
            item.isDefault ||
            (item.priceCoins === 0 && !item.milestone && !item.premiumOnly)
          ) {
            return true;
          }
          if (item.milestone) {
            return (
              Boolean(shop.milestones?.[item.milestone]?.achieved) ||
              Boolean(purchaseSourceMap[item.key])
            );
          }
          return unlockedKeySet.has(item.key);
        })
        .map((item) => item.key);
  const verifiedUnlockedSet = verifiedUnlockedKeys
    ? new Set(verifiedUnlockedKeys)
    : null;
  const effectiveShopGender = shop.gender === "FEMALE" ? "FEMALE" : "MALE";
  const activeEquippedCharacter = resolveEffectiveEquippedCharacter(
    shop.equippedCharacter,
    effectiveShopGender,
    {
      allowPremiumItems: isPremium || isStaffFreeShop,
      unlockedKeys: verifiedUnlockedKeys,
    }
  );

  const isItemUnlocked = (item: AvatarShopItem) => {
    if (isStaffFreeShop) return true;
    if (
      item.isDefault ||
      (item.priceCoins === 0 && !item.milestone && !item.premiumOnly)
    ) {
      return true;
    }
    if (item.milestone) {
      return (
        Boolean(shop.milestones?.[item.milestone]?.achieved) ||
        Boolean(purchaseSourceMap[item.key])
      );
    }
    return verifiedUnlockedSet ? verifiedUnlockedSet.has(item.key) : unlockedKeySet.has(item.key);
  };

  const isItemMyCollection = (item: AvatarShopItem) => isItemUnlocked(item);

  const myItemsCount = fullCatalog.filter(isItemMyCollection).length;
  const premiumItemsCount = fullCatalog.filter((i) => i.premiumOnly).length;

  const filteredItems = fullCatalog
    .filter((item) => {
      if (onlyPremiumItems && !item.premiumOnly) {
        return false;
      }
      if (onlyMyItems && !isItemMyCollection(item)) {
        return false;
      }
      if (activeSlot !== "ALL" && item.slot !== activeSlot) {
        return false;
      }
      if (rarityFilter !== "ALL" && item.rarity !== rarityFilter) {
        return false;
      }
      if (seasonFilter !== "ALL" && item.season !== seasonFilter) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (onlyMyItems) {
        const eqDiff =
          Number(activeEquippedCharacter[b.slot] === b.key) -
          Number(activeEquippedCharacter[a.slot] === a.key);
        if (eqDiff !== 0) return eqDiff;
      }
      if (activeSlot === "ALL") {
        const slotDiff = SLOT_SORT_RANK[a.slot] - SLOT_SORT_RANK[b.slot];
        if (slotDiff !== 0) return slotDiff;
      } else {
        const defaultDiff =
          Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault));
        if (defaultDiff !== 0) return defaultDiff;
      }
      const rarityDiff = RARITY_SORT_RANK[a.rarity] - RARITY_SORT_RANK[b.rarity];
      if (rarityDiff !== 0) return rarityDiff;
      return a.priceCoins - b.priceCoins;
    });

  const hasSecondaryFilter =
    rarityFilter !== "ALL" ||
    seasonFilter !== "ALL" ||
    onlyMyItems ||
    onlyPremiumItems;
  const resetSecondaryFilters = () => {
    setRarityFilter("ALL");
    setSeasonFilter("ALL");
    setOnlyMyItems(false);
    setOnlyPremiumItems(false);
  };
  const handleTogglePreview = (item: AvatarShopItem) => {
    const isRemoving = previewOverrides[item.slot] === item.key;
    const isSameAsEquipped = activeEquippedCharacter[item.slot] === item.key;
    const nextOverrides = { ...previewOverrides };
    if (isRemoving) {
      delete nextOverrides[item.slot];
    } else if (isSameAsEquipped) {
      if (item.slot in nextOverrides) {
        delete nextOverrides[item.slot];
      }
    } else {
      nextOverrides[item.slot] = item.key;
    }
    setPreviewOverrides(nextOverrides);
    const nextCount = Object.keys(nextOverrides).length;
    if (!isRemoving && !isSameAsEquipped) {
      showToast(
        `Đang mặc thử "${item.name}" — xem thay đổi ở khung nhân vật!`,
        "info",
        "Mặc thử",
        { key: "avatar-preview" }
      );
    } else if (nextCount === 0) {
      showToast("Đã quay lại đồ đang mặc.", "ok", "Đồ đang mặc", {
        key: "avatar-preview",
      });
    } else {
      showToast(
        `Đang mặc thử ${nextCount} món — xem thay đổi ở khung nhân vật.`,
        "info",
        "Mặc thử",
        { key: "avatar-preview" }
      );
    }
  };
  const selectedSeasonMeta =
    seasonFilter !== "ALL" ? AVATAR_SEASON_META[seasonFilter] : null;
  const isSelectedSeasonOpen =
    seasonFilter !== "ALL" ? activeSeasonSet.has(seasonFilter) : true;
  const displayedCharacter: EquippedCharacter = {
    ...activeEquippedCharacter,
    ...previewOverrides,
  };
  const hasPreview = Object.keys(previewOverrides).length > 0;
  const stageProfileBg =
    displayedCharacter.profileBg === "bg_none" && isPremium
      ? PREMIUM_DEFAULT_PROFILE_BG
      : AVATAR_PROFILE_BG_STYLES[displayedCharacter.profileBg] ||
        AVATAR_PROFILE_BG_STYLES.bg_none;
  const equippedProfileBg =
    activeEquippedCharacter.profileBg === "bg_none" && isPremium
      ? PREMIUM_DEFAULT_PROFILE_BG
      : AVATAR_PROFILE_BG_STYLES[activeEquippedCharacter.profileBg] ||
        AVATAR_PROFILE_BG_STYLES.bg_none;

  const currentClassesList = useMemo(
    () =>
      props.user.currentClasses && props.user.currentClasses.length > 0
        ? props.user.currentClasses
        : props.user.classes.map((code) => ({
            id: code,
            code,
            name: code,
            expiresAt: null,
            batchName: null,
          })),
    [props.user.classes, props.user.currentClasses]
  );

  const historyGroups = useMemo<ProfileClassRecentAttemptsGroup[]>(() => {
    if (props.recentAttemptsByClass) {
      return props.recentAttemptsByClass;
    }
    const activeIds = new Set(currentClassesList.map((c) => c.id));
    const groups: ProfileClassRecentAttemptsGroup[] = currentClassesList.map(
      (cls) => {
        const items: ProfileRecentAttemptItem[] = props.recentAttempts
          .filter((a) => (a.classIds ?? []).includes(cls.id))
          .map((a) => ({ ...a, classIds: a.classIds ?? [] }));
        return {
          key: cls.id,
          classId: cls.id,
          code: cls.code,
          name: cls.name,
          isOther: false,
          totalCount: items.length,
          attempts: items,
        };
      }
    );
    const otherItems: ProfileRecentAttemptItem[] = props.recentAttempts
      .filter((a) => !(a.classIds ?? []).some((cid) => activeIds.has(cid)))
      .map((a) => ({ ...a, classIds: a.classIds ?? [] }));
    if (otherItems.length > 0) {
      groups.push({
        key: "__OTHER__",
        classId: null,
        code: "Khác",
        name: "Bài chung / lớp cũ / giao trực tiếp",
        isOther: true,
        totalCount: otherItems.length,
        attempts: otherItems,
      });
    }
    return groups;
  }, [currentClassesList, props.recentAttempts, props.recentAttemptsByClass]);

  const defaultHistoryGroup =
    historyGroups.find((g) => g.totalCount > 0) ?? historyGroups[0] ?? null;
  const activeHistoryGroup =
    (selectedHistoryClassKey
      ? historyGroups.find((g) => g.key === selectedHistoryClassKey)
      : undefined) ?? defaultHistoryGroup;
  const joinedDateText = props.user.createdAt
    ? new Date(props.user.createdAt).toLocaleDateString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "Đang cập nhật";

  const unlockedMilestoneEntries = (
    Object.entries(shop.milestones ?? {}) as Array<[MilestoneKey, MilestoneProgress]>
  ).map(([key, progressState]) => ({
    key,
    meta: AVATAR_MILESTONE_META[key],
    progress: progressState,
  }));

  const seasonalFrameLabel = getSeasonalPremiumFrameMeta().seasonLabel;
  const mssvTooltipVisible = mssvHover || mssvTooltipOpen;
  const profileCardSurfaceClass =
    (needsProfileCheck || highlightPersonalInfo) && !justConfirmedReview
      ? "border-2 border-blue-500 bg-white ring-[3px] sm:ring-4 ring-blue-100 shadow-lg"
      : isPremium && isStudent
      ? "fbu-premium-card border-2 shadow-sm"
      : "border border-slate-200 bg-white shadow-sm";

  const flipDir = isPasswordFlipped ? 1 : -1;
  const profileFlipVariants = {
    enter: (dir: number) =>
      reduceMotion
        ? { opacity: 1, rotateY: 0, scale: 1 }
        : { opacity: 0.2, rotateY: dir * -90, scale: 0.94 },
    center: {
      opacity: 1,
      rotateY: 0,
      scale: 1,
      transition: reduceMotion
        ? { duration: 0 }
        : { duration: 0.28, ease: UX_EASE },
    },
    exit: (dir: number) =>
      reduceMotion
        ? { opacity: 1, rotateY: 0, scale: 1, transition: { duration: 0 } }
        : {
            opacity: 0.2,
            rotateY: dir * 90,
            scale: 0.94,
            transition: { duration: 0.22, ease: [0.4, 0, 1, 1] as const },
          },
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 pb-24 lg:pb-20">
      {/* 1. THẺ TRANG CÁ NHÂN LẬT 2 MẶT (Thông tin cá nhân <-> Đổi mật khẩu, lật 3D 2 pha qua AnimatePresence mode="wait" để không bao giờ chồng/lồng thẻ) */}
      <div
        id="personal-info-section"
        ref={personalInfoRef}
        className="scroll-mt-24 w-full min-w-0 max-w-full [perspective:1200px] sm:[perspective:1800px]"
      >
        <AnimatePresence mode="wait" initial={false} custom={flipDir}>
          {!isPasswordFlipped ? (
          <motion.section
            key="profile-front"
            custom={flipDir}
            variants={profileFlipVariants}
            initial={reduceMotion ? false : "enter"}
            animate="center"
            exit="exit"
            style={{ transformOrigin: "center center" }}
            data-testid={isStudent ? "student-identity-card" : "staff-identity-card"}
            className={`relative flex flex-col gap-5 w-full min-w-0 max-w-full box-border rounded-2xl p-4 sm:p-6 transition-shadow duration-300 ${profileCardSurfaceClass}`}
          >
        {isPremium && isStudent && (
          <div aria-hidden="true" className="fbu-premium-sheen-layer" />
        )}
        {needsProfileCheck && (
          <div
            role="status"
            data-testid="profile-review-banner"
            className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/90 px-3.5 py-3 text-xs sm:text-sm text-blue-950"
          >
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
            <div className="space-y-1 min-w-0">
              <div className="font-extrabold text-blue-900">
                Kiểm tra thông tin cá nhân
              </div>
              <p className="text-xs leading-relaxed text-blue-900/90">
                Vui lòng kiểm tra lại họ tên, Gmail, ngành học và số điện thoại
                Zalo để Learn on FBU hỗ trợ tài khoản khi cần. Ngành học và SĐT
                Zalo không bắt buộc nhập. Sau khi kiểm tra, hãy bấm{" "}
                <strong>“Lưu thông tin”</strong> hoặc{" "}
                <strong>“Thông tin của tôi đã đúng”</strong>.
              </p>
            </div>
          </div>
        )}

        {justConfirmedReview && (
          <div
            role="status"
            data-testid="profile-review-done-banner"
            className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2 text-emerald-950">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <div className="font-extrabold text-emerald-900">
                  Đã hoàn tất kiểm tra thông tin cá nhân!
                </div>
                <div className="text-[11px] text-emerald-800">
                  Lần đăng nhập sau hệ thống sẽ không nhắc lại đợt này nữa.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={homeReturnHref}
                data-testid="profile-return-home-btn"
                className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {homeReturnLabel}
              </Link>
              {isStudent && (
                <Link
                  href="/student/classes"
                  data-testid="profile-return-classes-btn"
                  className="inline-flex items-center justify-center rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  Vào lớp học
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Khung đầu trang gọn gàng, căn đều toàn bộ chiều ngang */}
        <div className="relative z-10 grid grid-cols-1 gap-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:gap-6">
          <div className="relative h-16 w-16 shrink-0 sm:h-[72px] sm:w-[72px]">
            <label
              title="Bấm vào ảnh đại diện để chọn hoặc thay ảnh"
              data-testid="profile-avatar-picker"
              className={`group relative flex h-full w-full cursor-pointer items-center justify-center rounded-full focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-offset-2 scroll-mb-40 ${
                isPremium ? "fbu-premium-avatar-wrap fbu-premium-avatar-wrap-lg" : ""
              }`}
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={
                    isStudent
                      ? `Ảnh đại diện ${fullName || props.user.fullName} — ${isPremium ? "Tài khoản Premium" : "Tài khoản Thường"}`
                      : `Ảnh đại diện ${fullName || props.user.fullName}`
                  }
                  data-testid="profile-overview-avatar-img"
                  data-account-tier={isStudent ? (isPremium ? "premium" : "standard") : "staff"}
                  className={`h-full w-full rounded-full object-cover transition group-hover:brightness-90 ${
                    isPremium
                      ? "ring-1 ring-white/90"
                      : "ring-2 ring-blue-200"
                  }`}
                />
              ) : (
                <div
                  data-avatar-inner="true"
                  data-testid="profile-overview-avatar-fallback"
                  data-account-tier={isStudent ? (isPremium ? "premium" : "standard") : "staff"}
                  aria-label={
                    isStudent
                      ? `Ảnh đại diện ${fullName || props.user.fullName} — ${isPremium ? "Tài khoản Premium" : "Tài khoản Thường"}`
                      : `Ảnh đại diện ${fullName || props.user.fullName}`
                  }
                  className={`flex h-full w-full items-center justify-center rounded-full text-xl font-extrabold text-white transition group-hover:brightness-95 ${
                    isPremium
                      ? "fbu-premium-crest-surface"
                      : "bg-blue-700 ring-2 ring-blue-200"
                  }`}
                >
                  {isPremium ? (
                    <MultiColorPremiumCrown className="h-9 w-9 sm:h-10 sm:w-10" />
                  ) : (
                    getInitials(fullName || props.user.fullName)
                  )}
                </div>
              )}

              {isPremium && (
                <span aria-hidden="true" className="fbu-premium-avatar-glint" />
              )}

              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-full bg-slate-900/45 text-white opacity-0 transition-opacity group-hover:opacity-100"
              >
                <Camera className="h-5 w-5" />
              </span>

              <input
                type="file"
                accept="image/*"
                aria-label="Chọn ảnh đại diện"
                data-testid="profile-avatar-file-input"
                onChange={(e) => {
                  void handleAvatarUpload(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-xs"
            >
              <Camera className="h-3 w-3" />
            </span>

            {avatarUrl && (
              <button
                type="button"
                aria-label="Xóa ảnh đại diện"
                title="Xóa ảnh đại diện"
                data-testid="profile-avatar-remove-btn"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setAvatarUrl(null);
                  setSaveFeedback(null);
                }}
                className="absolute -top-0.5 -right-0.5 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white bg-rose-600 text-white shadow-sm transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="min-w-0 space-y-1 md:px-2">
            <div className="flex flex-wrap items-center gap-2">
              <StyledUserName
                name={fullName || props.user.fullName}
                effectKey={activeEquippedCharacter.nameEffect}
                isPremium={isPremium}
                showPremiumBadge={false}
                suppressLeadingCrown={isPremium}
                badgeSize="sm"
                className="text-lg font-extrabold break-words sm:text-xl"
              />
              {savedPersonalSnapshot.nickname && (
                <StudentNickname
                  nickname={savedPersonalSnapshot.nickname}
                  nicknameColor={savedPersonalSnapshot.nicknameColor}
                  nicknameSparkle={savedPersonalSnapshot.nicknameSparkle}
                  nicknameIcon={savedPersonalSnapshot.nicknameIcon}
                  isPremium={isPremium}
                />
              )}
              {isStudent && (
                <button
                  type="button"
                  data-testid="profile-premium-toggle-btn"
                  aria-expanded={showPremiumInfo}
                  aria-controls="profile-premium-info-panel"
                  title={
                    showPremiumInfo
                      ? "Thu gọn giải thích về Premium"
                      : "Bấm để xem giải thích & quyền lợi Premium"
                  }
                  onClick={() => setShowPremiumInfo((v) => !v)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 ${
                    isPremium
                      ? "fbu-premium-badge hover:brightness-105"
                      : "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  <Crown
                    className={`h-3 w-3 shrink-0 ${
                      isPremium ? "" : "text-amber-600"
                    }`}
                  />
                  <span>{isPremium ? "Premium" : "Premium là gì?"}</span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform duration-200 ${
                      showPremiumInfo ? "rotate-180" : ""
                    }`}
                  />
                </button>
              )}
            </div>

            {!isStudent && (
              <p className="text-xs font-medium text-slate-600 break-words">
                Tài khoản{" "}
                <strong className="text-slate-800">
                  {props.user.role === "ADMIN" ? "Quản trị viên" : "Giảng viên"}
                </strong>{" "}
                Learn on FBU
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-slate-200/70 pt-3 text-xs text-slate-600 md:flex md:flex-col md:items-end md:gap-1 md:border-t-0 md:border-l md:border-slate-200/70 md:pl-6 md:pt-0">
            {!isStudent && (
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span>Mã tài khoản:</span>
                <strong className="font-mono font-bold text-slate-900">
                  {username}
                </strong>
              </div>
            )}
            <div
              className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                isStudent ? "col-span-2" : ""
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>Tham gia:</span>
              <strong className="text-slate-900">{joinedDateText}</strong>
            </div>
          </div>
        </div>

        {/* Khung giải thích Premium (bấm nút Premium cạnh tên để mở/thu gọn) */}
        {isStudent && (
          <AnimatePresence initial={false}>
            {showPremiumInfo && (
              <motion.div
                id="profile-premium-info-panel"
                data-testid="profile-premium-info-panel"
                key="profile-premium-info-panel"
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.22, ease: UX_EASE }}
                className="overflow-hidden"
              >
                <div
                  className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 ${
                    isPremium
                      ? "border-amber-300 bg-amber-50/70"
                      : "border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-sky-50/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <PremiumBadge size="xs" title="Thông tin gói Premium" />
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Premium là gì?
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap ${
                            isPremium
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {isPremium
                            ? props.user.premiumExpiresAt
                              ? `Bạn đang dùng gói Premium (HSD: ${new Date(
                                  props.user.premiumExpiresAt
                                ).toLocaleDateString("vi-VN", {
                                  timeZone: "Asia/Ho_Chi_Minh",
                                })})`
                              : "Bạn đang dùng gói Premium (Vĩnh viễn)"
                            : "Bạn đang dùng gói Thường"}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600">
                        Premium là gói nâng cấp tài khoản sinh viên trên Learn
                        on FBU giúp tăng lượt làm bài mỗi ngày, nổi bật hơn trên
                        Bảng Phong Thần và mở khóa phụ kiện nhân vật riêng.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Đóng giải thích Premium"
                      onClick={() => setShowPremiumInfo(false)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div
                      className={`rounded-xl border p-3 ${
                        !isPremium
                          ? "border-blue-300 bg-white ring-1 ring-blue-100"
                          : "border-slate-200 bg-white/95"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                          <span>Sinh viên Thường</span>
                        </span>
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10.5px] font-bold text-blue-800 whitespace-nowrap">
                          {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài
                        </span>
                      </div>
                      <ul className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-slate-600">
                        <li>
                          •{" "}
                          <strong className="text-slate-900">
                            {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày cho
                            mỗi bài
                          </strong>{" "}
                          (tự reset 00:00 giờ VN).
                        </li>
                        <li>
                          • Học đủ 100% tài liệu, bài ôn &amp; đề kiểm tra.
                        </li>
                        <li>
                          • Xem &amp; mặc thử vật phẩm{" "}
                          <strong className="text-amber-800">Chỉ Premium</strong>{" "}
                          trong Cửa hàng nhân vật.
                        </li>
                      </ul>
                    </div>

                    <div
                      className={`rounded-xl border p-3 ${
                        isPremium
                          ? "border-amber-400 bg-white ring-1 ring-amber-200/80"
                          : "border-amber-300/90 bg-white/95"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                          <Crown className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>Tài khoản Premium</span>
                        </span>
                        <span className="fbu-premium-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap">
                          <Zap className="h-2.5 w-2.5 shrink-0" />
                          <span>
                            {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài
                          </span>
                        </span>
                      </div>
                      <ul className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-slate-700">
                        <li>
                          •{" "}
                          <strong className="text-amber-900">
                            {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày cho
                            mỗi bài
                          </strong>{" "}
                          (hơn 6 lần thường, tự reset 00:00 giờ VN).
                        </li>
                        <li>
                          • <strong>Tráo câu hỏi &amp; đáp án A/B/C/D</strong>,
                          về thứ tự gốc, lưu chế độ tráo yêu thích, ôn riêng câu
                          sai &amp; vòng ôn nhanh 10/20/30 câu.
                        </li>
                        <li>
                          • <strong>Biệt danh màu, lấp lánh &amp; biểu tượng</strong>{" "}
                          (đổi 1 lần/ngày), khung vàng ({seasonalFrameLabel}),
                          tên ánh kim, pet đội vương miện &amp; thống kê tiến bộ đẹp hơn.
                        </li>
                        <li>
                          • Tặng ngay{" "}
                          <strong>
                            {PREMIUM_WELCOME_BONUS_COINS.toLocaleString("vi-VN")}{" "}
                            Xu Chăm
                          </strong>{" "}
                          (1 lần khi lên Premium vĩnh viễn; gói theo ngày không kèm Xu) để đổi phụ kiện{" "}
                          <strong className="text-amber-900">Chỉ Premium</strong>.
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>
                        Công bằng học tập: không cộng điểm thi, không cộng Điểm
                        Chăm, không khóa nội dung học.
                      </span>
                    </span>
                    <button
                      type="button"
                      data-testid="profile-view-premium-items-btn"
                      onClick={() => {
                        setOnlyPremiumItems(true);
                        setOnlyMyItems(false);
                        setActiveSlot("ALL");
                        setRarityFilter("ALL");
                        setSeasonFilter("ALL");
                        window.requestAnimationFrame(() => {
                          shopSectionRef.current?.scrollIntoView({
                            behavior: reduceMotion ? "auto" : "smooth",
                            block: "start",
                          });
                        });
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span>
                        {isPremium
                          ? "Xem Cửa hàng Chỉ Premium →"
                          : "Xem vật phẩm Chỉ Premium →"}
                      </span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {/* Form Thông tin cá nhân DUY NHẤT */}
        <form
          noValidate
          onSubmit={handleSubmit}
          data-testid="profile-edit-form"
          className="w-full min-w-0 max-w-full border-t border-slate-200/80 pt-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 className="text-base font-extrabold text-slate-900">
                Thông tin cá nhân
              </h2>
              {hasUnsavedPersonalChanges && (
                <span
                  data-testid="profile-unsaved-badge"
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900"
                >
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-500" />
                  <span>Chưa lưu thay đổi</span>
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="profile-flip-to-password-btn"
              onClick={() => {
                setPasswordFeedback(null);
                setHasFlippedOnce(true);
                setIsPasswordFlipped(true);
              }}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-blue-800 transition hover:bg-blue-100 scroll-mb-40"
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span>Đổi mật khẩu</span>
            </button>
          </div>

          {saveFeedback && (
            <div
              role={saveFeedback.type === "err" ? "alert" : "status"}
              data-testid="profile-save-feedback"
              className={`flex min-w-0 items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                saveFeedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              {saveFeedback.type === "ok" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span className="min-w-0 break-words">{saveFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 min-w-0 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="profile-input-fullname"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Họ và tên *
              </label>
              <input
                id="profile-input-fullname"
                type="text"
                data-testid="profile-input-fullname"
                aria-invalid={Boolean(fieldErrors.fullName)}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (fieldErrors.fullName) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      fullName: undefined,
                    }));
                  }
                }}
                placeholder="VD: Nguyễn Văn A"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none transition scroll-mb-40 ${
                  fieldErrors.fullName
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {fieldErrors.fullName && (
                <p
                  role="alert"
                  data-testid="profile-error-fullname"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700">
                <span>{isStudent ? "MSV" : "Mã tài khoản"}</span>
                <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                  <Lock className="h-2.5 w-2.5" />
                  Khóa cố định
                </span>
              </label>
              <div
                ref={mssvWrapRef}
                onMouseEnter={() => setMssvHover(true)}
                onMouseLeave={() => setMssvHover(false)}
                onClick={() => setMssvTooltipOpen((v) => !v)}
                className="relative w-full min-w-0 cursor-help"
              >
                <input
                  type="text"
                  readOnly
                  disabled
                  data-testid="profile-input-username"
                  aria-describedby={mssvTooltipVisible ? "mssv-lock-tooltip" : undefined}
                  title="Mã sinh viên được khóa để bảo toàn lịch sử bài thi và bảng điểm."
                  value={username}
                  className="pointer-events-none box-border w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-slate-100 py-2.5 pl-3.5 pr-10 text-base sm:text-sm font-mono uppercase text-slate-600 outline-none scroll-mb-40"
                />
                <button
                  type="button"
                  data-testid="profile-mssv-lock-trigger"
                  aria-label="Giải thích vì sao mã sinh viên bị khóa"
                  aria-expanded={mssvTooltipVisible}
                  onFocus={() => setMssvHover(true)}
                  onBlur={() => setMssvHover(false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMssvTooltipOpen((v) => !v);
                  }}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-slate-500 transition hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Lock className="h-4 w-4" />
                </button>
                {mssvTooltipVisible && (
                  <div
                    id="mssv-lock-tooltip"
                    role="tooltip"
                    data-testid="mssv-lock-tooltip"
                    className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-[11.5px] font-medium leading-snug text-white shadow-lg sm:right-auto sm:max-w-xs"
                  >
                    Mã sinh viên được khóa để bảo toàn lịch sử bài thi và bảng điểm.
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-input-email"
                className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Mail className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span>Gmail</span>
              </label>
              <input
                id="profile-input-email"
                type="email"
                data-testid="profile-input-email"
                aria-invalid={Boolean(fieldErrors.email)}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      email: undefined,
                    }));
                  }
                }}
                placeholder="VD: nguyenvana@gmail.com"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none transition scroll-mb-36 ${
                  fieldErrors.email
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {fieldErrors.email && (
                <p
                  role="alert"
                  data-testid="profile-error-email"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-input-phone"
                className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>SĐT Zalo (không bắt buộc)</span>
              </label>
              <input
                id="profile-input-phone"
                type="tel"
                inputMode="numeric"
                data-testid="profile-input-phone"
                aria-invalid={Boolean(fieldErrors.phone)}
                value={phone}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setPhone(nextVal);
                  if (fieldErrors.phone) {
                    const check = validateOptionalZaloPhone(nextVal);
                    setFieldErrors((prev) => ({
                      ...prev,
                      phone: check.ok
                        ? undefined
                        : check.error ||
                          "SĐT Zalo phải gồm đúng 10 chữ số, bắt đầu bằng 0 (VD: 0356458178).",
                    }));
                  }
                }}
                onBlur={() => {
                  if (!phone.trim()) {
                    setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                    return;
                  }
                  const check = validateOptionalZaloPhone(phone);
                  setFieldErrors((prev) => ({
                    ...prev,
                    phone: check.ok
                      ? undefined
                      : check.error ||
                        "SĐT Zalo phải gồm đúng 10 chữ số, bắt đầu bằng 0 (VD: 0356458178).",
                  }));
                }}
                placeholder="VD: 0356458178 (có thể bỏ trống)"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono placeholder:font-sans outline-none transition scroll-mb-36 ${
                  fieldErrors.phone
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {fieldErrors.phone && (
                <p
                  role="alert"
                  data-testid="profile-error-phone"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {fieldErrors.phone}
                </p>
              )}
            </div>

            <div className="min-w-0 sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngành học (không bắt buộc)
              </label>
              <AnimatedSelect<string>
                id="profile-select-major"
                ariaLabel="Chọn ngành học"
                value={major}
                className="w-full min-w-0 max-w-full"
                buttonClassName="min-w-0 max-w-full text-base sm:text-sm"
                onChange={(val) => {
                  setMajor(val);
                  if (fieldErrors.major) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      major: undefined,
                    }));
                  }
                }}
                options={majorSelectOptions}
              />
              {fieldErrors.major && (
                <p
                  role="alert"
                  data-testid="profile-error-major"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {fieldErrors.major}
                </p>
              )}
            </div>

            {/* Ô Biệt danh (tối đa 20 ký tự, có thể bỏ trống) + hiệu ứng riêng cho Premium */}
            <div className="min-w-0 sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="profile-input-nickname"
                  className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-800"
                >
                  <span>Biệt danh (không bắt buộc)</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200 tabular-nums">
                    {Array.from(nickname).length}/{NICKNAME_MAX_LENGTH} ký tự
                  </span>
                </label>
                {nickname.trim() && (
                  <StudentNickname
                    nickname={nickname.trim()}
                    nicknameColor={isPremium || !isStudent ? nicknameColor : "default"}
                    nicknameSparkle={isPremium || !isStudent ? nicknameSparkle : false}
                    nicknameIcon={isPremium || !isStudent ? nicknameIcon : ""}
                    isPremium={isPremium || !isStudent}
                  />
                )}
              </div>

              <input
                id="profile-input-nickname"
                type="text"
                maxLength={NICKNAME_MAX_LENGTH}
                data-testid="profile-input-nickname"
                aria-invalid={Boolean(fieldErrors.nickname)}
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (fieldErrors.nickname) {
                    setFieldErrors((prev) => ({ ...prev, nickname: undefined }));
                  }
                }}
                placeholder="VD: Cá Voi Xanh (bỏ trống nếu không dùng)"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none transition ${
                  fieldErrors.nickname
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />

              {(() => {
                const cd = checkNicknameCooldown({
                  nicknameUpdatedAt,
                  isPremium,
                });
                return (
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Hiển thị trên Bảng Phong Thần, hồ sơ và khung nhân vật (nếu bạn ẩn tên trên Bảng Phong Thần thì cả họ tên lẫn biệt danh đều không hiện công khai). Không chứa SĐT, Gmail, link, từ tục hoặc tên giảng viên/Admin.{" "}
                    {isStudent && (
                      <strong className={cd.canChange ? "text-emerald-700" : "text-amber-800"}>
                        {cd.canChange
                          ? isPremium
                            ? "Premium: đổi tối đa 1 lần/ngày."
                            : "Sinh viên thường: đổi tối đa 1 lần/7 ngày."
                          : cd.message}
                      </strong>
                    )}
                  </p>
                );
              })()}

              {fieldErrors.nickname && (
                <p
                  role="alert"
                  data-testid="profile-error-nickname"
                  className="break-words text-[11px] font-semibold text-rose-600"
                >
                  {fieldErrors.nickname}
                </p>
              )}

              {(isPremium || !isStudent) && (
                <div
                  data-testid="profile-nickname-premium-styles"
                  className="space-y-2 border-t border-amber-200/80 pt-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900">
                      <Crown className="h-3.5 w-3.5 text-amber-600" />
                      Trang trí biệt danh Premium:
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={nicknameSparkle}
                        onChange={(e) => setNicknameSparkle(e.target.checked)}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      <span>Hiệu ứng lấp lánh nhẹ</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {NICKNAME_COLORS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setNicknameColor(c.key)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                          nicknameColor === c.key
                            ? "border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-400"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full ${c.swatchClass}`} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <span className="mr-1 text-[11px] font-semibold text-slate-600">
                      Biểu tượng:
                    </span>
                    {NICKNAME_ICONS.map((ic) => (
                      <button
                        key={ic.key || "none"}
                        type="button"
                        title={ic.label}
                        onClick={() => setNicknameIcon(ic.key)}
                        className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg border px-1.5 text-xs transition ${
                          nicknameIcon === ic.key
                            ? "border-amber-500 bg-amber-100 font-bold text-amber-950"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {ic.emoji || "Không"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className={`flex flex-col gap-3 rounded-xl border p-3 min-w-0 sm:flex-row sm:items-center ${
              hasUnsavedPersonalChanges
                ? "justify-between border-amber-300 bg-amber-50/70"
                : "justify-end border-transparent bg-transparent p-0 pt-1"
            }`}
          >
            {hasUnsavedPersonalChanges && (
              <div className="min-w-0 text-xs font-bold text-amber-900">
                Bạn có thay đổi chưa lưu — hãy bấm “Lưu thông tin” để cập nhật.
              </div>
            )}

            <div className="flex flex-col gap-2 min-w-0 shrink-0 sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={confirmingReview || saving}
                onClick={() => void handleConfirmInfoCorrect()}
                data-testid="profile-confirm-correct-btn"
                className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 sm:w-auto sm:text-sm scroll-mb-40"
              >
                {confirmingReview ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span className="break-words text-center">Thông tin của tôi đã đúng</span>
              </button>

              <button
                type="submit"
                disabled={saving || confirmingReview}
                data-testid="profile-save-btn"
                className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50 sm:w-auto sm:text-sm scroll-mb-40"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 shrink-0" />
                )}
                <span>Lưu thông tin</span>
              </button>
            </div>
          </div>
        </form>
        {hasFlippedOnce && !reduceMotion && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            <motion.span
              initial={{ x: "160%", opacity: 0.55 }}
              animate={{ x: "-120%", opacity: 0 }}
              transition={{ duration: 0.5, delay: 0.06, ease: UX_EASE }}
              className={`absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent ${
                isPremium ? "via-amber-200/30" : "via-blue-200/35"
              } to-transparent`}
            />
          </div>
        )}
      </motion.section>
      ) : (
      <motion.section
        key="profile-password"
        id="security-section"
        custom={flipDir}
        variants={profileFlipVariants}
        initial={reduceMotion ? false : "enter"}
        animate="center"
        exit="exit"
        style={{ transformOrigin: "center center" }}
        data-testid="profile-password-section"
        className={`relative flex flex-col gap-5 w-full min-w-0 max-w-full box-border rounded-2xl p-4 sm:p-6 ${profileCardSurfaceClass}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4">
          <div className="min-w-0 space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
              <KeyRound className="h-5 w-5 text-blue-600 shrink-0" />
              <span>Đổi mật khẩu</span>
            </h2>
            <p className="text-xs leading-relaxed text-slate-500 break-words">
              Tối thiểu 8 ký tự gồm chữ cái và số. Nhập đủ 3 ô rồi bấm “Đổi mật khẩu”.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="profile-toggle-show-passwords"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 scroll-mb-40"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="h-3.5 w-3.5 shrink-0" />
                  <span>Ẩn mật khẩu</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>Hiện mật khẩu</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="profile-flip-back-btn"
              onClick={() => {
                setHasFlippedOnce(true);
                setIsPasswordFlipped(false);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 scroll-mb-40"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>Quay lại trang cá nhân</span>
            </button>
          </div>
        </div>

        <form
          noValidate
          onSubmit={handlePasswordSubmit}
          data-testid="profile-password-form"
          className="w-full min-w-0 max-w-full space-y-4"
        >
          {passwordFeedback && (
            <div
              role={passwordFeedback.type === "err" ? "alert" : "status"}
              data-testid="profile-password-feedback"
              className={`flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold sm:flex-row sm:items-center sm:justify-between ${
                passwordFeedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              <div className="flex min-w-0 items-start gap-2">
                {passwordFeedback.type === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span className="min-w-0 break-words">{passwordFeedback.text}</span>
              </div>
              {passwordFeedback.type === "ok" && (
                <button
                  type="button"
                  onClick={() => {
                    setHasFlippedOnce(true);
                    setIsPasswordFlipped(false);
                  }}
                  className="inline-flex shrink-0 self-start items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 sm:self-center"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                  <span>Về mặt trước</span>
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 min-w-0 sm:grid-cols-3">
            <div className="min-w-0">
              <label
                htmlFor="profile-input-current-password"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Mật khẩu hiện tại *
              </label>
              <input
                id="profile-input-current-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="current-password"
                data-testid="profile-input-current-password"
                aria-invalid={Boolean(passwordErrors.currentPassword)}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (passwordErrors.currentPassword) {
                    setPasswordErrors((prev) => ({
                      ...prev,
                      currentPassword: undefined,
                    }));
                  }
                }}
                placeholder="Nhập mật khẩu hiện tại"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none scroll-mb-40 ${
                  passwordErrors.currentPassword
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {passwordErrors.currentPassword && (
                <p
                  role="alert"
                  data-testid="profile-error-current-password"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {passwordErrors.currentPassword}
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-input-new-password"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Mật khẩu mới *
              </label>
              <input
                id="profile-input-new-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                data-testid="profile-input-new-password"
                aria-invalid={Boolean(passwordErrors.newPassword)}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (passwordErrors.newPassword) {
                    setPasswordErrors((prev) => ({
                      ...prev,
                      newPassword: undefined,
                    }));
                  }
                }}
                placeholder="Tối thiểu 8 ký tự (chữ + số)"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none scroll-mb-40 ${
                  passwordErrors.newPassword
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {passwordErrors.newPassword && (
                <p
                  role="alert"
                  data-testid="profile-error-new-password"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {passwordErrors.newPassword}
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-input-confirm-password"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Nhập lại mật khẩu mới *
              </label>
              <input
                id="profile-input-confirm-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                data-testid="profile-input-confirm-password"
                aria-invalid={Boolean(passwordErrors.confirmNewPassword)}
                value={confirmNewPassword}
                onChange={(e) => {
                  setConfirmNewPassword(e.target.value);
                  if (passwordErrors.confirmNewPassword) {
                    setPasswordErrors((prev) => ({
                      ...prev,
                      confirmNewPassword: undefined,
                    }));
                  }
                }}
                placeholder="Nhập lại mật khẩu mới"
                className={`box-border w-full min-w-0 max-w-full rounded-xl border bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none scroll-mb-40 ${
                  passwordErrors.confirmNewPassword
                    ? "border-rose-500 ring-2 ring-rose-100"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
              {passwordErrors.confirmNewPassword && (
                <p
                  role="alert"
                  data-testid="profile-error-confirm-password"
                  className="mt-1 break-words text-[11px] font-semibold text-rose-600"
                >
                  {passwordErrors.confirmNewPassword}
                </p>
              )}
            </div>
          </div>

          <div
            className={`flex flex-col gap-3 rounded-xl border p-3 min-w-0 sm:flex-row sm:items-center ${
              hasPasswordInput
                ? "justify-between border-amber-300 bg-amber-50/70"
                : "justify-end border-transparent bg-transparent p-0 pt-1"
            }`}
          >
            {hasPasswordInput && (
              <div className="min-w-0 text-xs font-bold text-amber-900">
                Mật khẩu mới chưa được lưu — bấm “Đổi mật khẩu” để áp dụng.
              </div>
            )}
            <button
              type="submit"
              disabled={savingPassword}
              data-testid="profile-password-submit-btn"
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50 sm:w-auto sm:text-sm scroll-mb-40"
            >
              {savingPassword ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4 shrink-0" />
              )}
              <span>Đổi mật khẩu</span>
            </button>
          </div>
        </form>
        {hasFlippedOnce && !reduceMotion && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            <motion.span
              initial={{ x: "-120%", opacity: 0.55 }}
              animate={{ x: "160%", opacity: 0 }}
              transition={{ duration: 0.5, delay: 0.06, ease: UX_EASE }}
              className={`absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent ${
                isPremium ? "via-amber-200/30" : "via-blue-200/35"
              } to-transparent`}
            />
          </div>
        )}
      </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* 2. SLOGAN & HIỂN THỊ (mỗi mục 1 dòng: Hiệu ứng -> Gmail -> Slogan xổ xuống) */}
      <section
        id="display-settings-section"
        ref={displaySettingsRef}
        data-testid="display-settings-section"
        className="scroll-mt-24 w-full min-w-0 max-w-full box-border rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-3"
      >
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">
            Slogan &amp; hiển thị
          </h2>
          <p className="text-xs leading-relaxed text-slate-500 break-words">
            Bấm vào dòng Slogan chạy của tôi để mở hoặc thu gọn phần chỉnh sửa.
          </p>
        </div>

        <div className="space-y-2.5">
          {/* 1. Hiệu ứng chuyển động */}
          <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs sm:text-sm font-bold text-slate-800 break-words">
                  Hiệu ứng chuyển động (Tuyết rơi, Pet &amp; Hoạt ảnh)
                </span>
                <span
                  data-testid="profile-motion-save-state"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    motionSaveState === "saving"
                      ? "bg-blue-100 text-blue-800"
                      : motionSaveState === "error"
                      ? "bg-rose-100 text-rose-800"
                      : motionSaveState === "saved"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200/80 text-slate-600"
                  }`}
                >
                  {motionSaveState === "saving" ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : motionSaveState === "error" ? (
                    <span>Lưu lỗi</span>
                  ) : motionSaveState === "saved" ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Đã lưu</span>
                    </>
                  ) : (
                    <span>Lưu ngay</span>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-slate-500 break-words">
                {reduceMotion
                  ? "Đã tắt tuyết rơi, dừng thú cưng di chuyển và giảm hoạt ảnh toàn web."
                  : "Hiệu ứng tuyết rơi, thú cưng di chuyển và hoạt ảnh đang bật."}
              </div>
              {motionSaveError && (
                <p
                  role="alert"
                  className="text-[11px] font-semibold text-rose-600 break-words"
                >
                  {motionSaveError}
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              data-testid="profile-toggle-motion"
              aria-checked={!reduceMotion}
              aria-busy={togglingMotion}
              disabled={togglingMotion}
              onClick={() => void handleToggleReduceMotion()}
              className={`inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-60 scroll-mb-40 ${
                !reduceMotion
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {reduceMotion ? "Đã TẮT" : "Đang BẬT"}
            </button>
          </div>

          {/* 2. Thông báo tự động qua Gmail */}
          <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800 break-words">
                  <Bell className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  <span>Thông báo tự động qua Gmail</span>
                </span>
                <span
                  data-testid="profile-email-notify-save-state"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    emailNotifySaveState === "saving"
                      ? "bg-blue-100 text-blue-800"
                      : emailNotifySaveState === "error"
                      ? "bg-rose-100 text-rose-800"
                      : emailNotifySaveState === "saved"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200/80 text-slate-600"
                  }`}
                >
                  {emailNotifySaveState === "saving" ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : emailNotifySaveState === "error" ? (
                    <span>Lưu lỗi</span>
                  ) : emailNotifySaveState === "saved" ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Đã lưu</span>
                    </>
                  ) : (
                    <span>Lưu ngay</span>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-slate-500 break-words">
                {emailNotificationsEnabled
                  ? "Đang bật nhận mail đề mới, nhắc còn 1 lượt, nhắc sắp hết hạn đợt (có nút ngừng nhận ngay trong thư)."
                  : "Đã tắt thông báo học tập qua Gmail. Bạn vẫn nhận được thư tài khoản, mật khẩu tạm và duyệt lớp bắt buộc."}
              </div>
              {emailNotifySaveError && (
                <p
                  role="alert"
                  className="text-[11px] font-semibold text-rose-600 break-words"
                >
                  {emailNotifySaveError}
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              data-testid="profile-toggle-email-notify"
              aria-checked={emailNotificationsEnabled}
              aria-busy={togglingEmailNotify}
              disabled={togglingEmailNotify}
              onClick={() => void handleToggleEmailNotifications()}
              className={`inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-60 scroll-mb-40 ${
                emailNotificationsEnabled
                  ? "bg-blue-700 text-white hover:bg-blue-800"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {emailNotificationsEnabled ? "Đang BẬT" : "Đã TẮT"}
            </button>
          </div>

          {/* 2b. Hiển thị tên trên Bảng Phong Thần (chỉ dành cho sinh viên) */}
          {isStudent && (
            <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800 break-words">
                    <Trophy className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Hiển thị tên trên Bảng Phong Thần</span>
                  </span>
                  <span
                    data-testid="profile-leaderboard-vis-save-state"
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      leaderboardVisSaveState === "saving"
                        ? "bg-blue-100 text-blue-800"
                        : leaderboardVisSaveState === "error"
                        ? "bg-rose-100 text-rose-800"
                        : leaderboardVisSaveState === "saved"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {leaderboardVisSaveState === "saving" ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Đang lưu...</span>
                      </>
                    ) : leaderboardVisSaveState === "error" ? (
                      <span>Lưu lỗi</span>
                    ) : leaderboardVisSaveState === "saved" ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Đã lưu</span>
                      </>
                    ) : (
                      <span>Lưu ngay</span>
                    )}
                  </span>
                </div>
                <div className="text-[11px] leading-snug text-slate-500 break-words">
                  {showOnLeaderboard
                    ? "Tên của bạn có thể xuất hiện trong Top 20 công khai trên Bảng Phong Thần và trang chủ (MSV, Gmail, SĐT luôn được ẩn với người khác)."
                    : "Đang ẩn tên khỏi Top 20 công khai và trang chủ. Bạn vẫn xem được hạng và điểm của chính mình trong Hồ sơ và Tiến độ; giảng viên/Admin vẫn xem đầy đủ để quản lý."}
                </div>
                {leaderboardVisSaveError && (
                  <p
                    role="alert"
                    className="text-[11px] font-semibold text-rose-600 break-words"
                  >
                    {leaderboardVisSaveError}
                  </p>
                )}
              </div>
              <button
                type="button"
                role="switch"
                data-testid="profile-toggle-leaderboard-visibility"
                aria-checked={showOnLeaderboard}
                aria-busy={togglingLeaderboardVis}
                disabled={togglingLeaderboardVis}
                onClick={() => void handleToggleLeaderboardVisibility()}
                className={`inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-60 scroll-mb-40 ${
                  showOnLeaderboard
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {showOnLeaderboard ? "Đang BẬT" : "Đã TẮT"}
              </button>
            </div>
          )}

          {/* 3. Slogan chạy của tôi (bấm dòng để xổ xuống/thu lên) */}
          <div ref={sloganSectionRef}>
            <ProfileSloganControl
              embedded
              userId={props.user.id}
              username={username}
              email={email || props.user.email}
              phone={phone || props.user.phone}
              reduceMotion={reduceMotion}
              initialSettings={props.initialSloganSettings}
            />
          </div>
        </div>
      </section>

      {/* 3. NHÂN VẬT & PHỤ KIỆN (Nhân vật hoạt họa & Cửa hàng Xu Chăm — KHÔNG TIỀN THẬT) */}
      <section
        ref={shopSectionRef}
        id="avatar-shop-section"
        className={`scroll-mt-24 rounded-2xl border p-4 sm:p-6 shadow-sm space-y-5 transition-colors ${
          equippedProfileBg.cardClass !== "border-slate-200 bg-white"
            ? `${equippedProfileBg.cardClass}`
            : "border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/70"
        }`}
      >
        <div
          className={`flex flex-col gap-3 border-b pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between ${
            equippedProfileBg.isDark
              ? "border-white/15"
              : "border-indigo-100"
          }`}
        >
          <div className="w-full min-w-0 space-y-2 sm:w-auto sm:flex-1 sm:space-y-1">
            <div className="flex items-start gap-2.5 sm:gap-3">
              <div
                aria-hidden="true"
                className={`mt-0.5 flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border ${
                  equippedProfileBg.isDark
                    ? "border-white/20 bg-white/10 text-amber-300"
                    : "border-indigo-200 bg-indigo-100 text-indigo-700"
                }`}
              >
                <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                  <h2
                    className={`line-clamp-2 text-base sm:text-lg font-extrabold tracking-tight leading-snug ${
                      equippedProfileBg.isDark ? "text-white" : "text-slate-900"
                    }`}
                  >
                    Tủ đồ nhân vật &amp; Cửa hàng Xu Chăm
                  </h2>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                      equippedProfileBg.isDark
                        ? "bg-white/15 text-white"
                        : "bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    {effectiveShopGender === "FEMALE" ? "Mẫu Nữ" : "Mẫu Nam"}
                  </span>
                </div>
                <p
                  className={`hidden max-w-2xl text-xs leading-relaxed sm:block ${
                    equippedProfileBg.isDark ? "text-slate-200" : "text-slate-600"
                  }`}
                >
                  {isStudent
                    ? "Tự do phối phụ kiện, khung & hiệu ứng tên bằng 100% Xu Chăm từ học tập (không thu tiền) — hiển thị trực tiếp trên Bảng Phong Thần."
                    : "Giảng viên và Quản trị viên được mở khóa miễn phí toàn bộ phụ kiện, khung và hiệu ứng tên để hiển thị trên hồ sơ cá nhân."}
                </p>
              </div>
            </div>
            <p
              className={`w-full text-xs leading-relaxed sm:hidden ${
                equippedProfileBg.isDark ? "text-slate-200" : "text-slate-600"
              }`}
            >
              {isStudent
                ? "Tự do phối phụ kiện, khung & hiệu ứng tên bằng 100% Xu Chăm từ học tập (không thu tiền) — hiển thị trực tiếp trên Bảng Phong Thần."
                : "Giảng viên và Quản trị viên được mở khóa miễn phí toàn bộ phụ kiện, khung và hiệu ứng tên để hiển thị trên hồ sơ cá nhân."}
            </p>
          </div>

          <div className="flex w-full items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 shadow-2xs sm:w-auto sm:justify-start sm:px-4 sm:py-2.5">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-amber-600" />
              <div className="text-[11px] font-bold uppercase text-amber-800 sm:hidden">
                {isStaffFreeShop ? "Đặc quyền tài khoản" : "Xu Chăm hiện có"}
              </div>
            </div>
            <div className="sm:space-y-0">
              <div className="hidden text-[11px] font-bold uppercase text-amber-800 sm:block">
                {isStaffFreeShop ? "Đặc quyền tài khoản" : "Xu Chăm hiện có"}
              </div>
              <div className="text-base sm:text-lg font-extrabold text-amber-950 tabular-nums whitespace-nowrap">
                {isStaffFreeShop
                  ? "Mở khóa miễn phí"
                  : `${shop.availableCoins.toLocaleString("vi-VN")} Xu`}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 min-w-0 lg:grid-cols-[268px_minmax(0,1fr)] lg:items-start">
          {/* Xem trước nhân vật + Chọn giới tính */}
          <div
            className={`flex flex-col items-center justify-between rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-4 lg:sticky lg:top-20 ${stageProfileBg.cardClass}`}
          >
            <div className="w-full flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`rounded-full px-2.5 py-0.5 font-bold ${
                  hasPreview
                    ? "bg-amber-100 text-amber-900"
                    : stageProfileBg.isDark
                    ? "bg-white/15 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {hasPreview
                  ? `👀 Đang mặc thử (${Object.keys(previewOverrides).length} món)`
                  : "✓ Đồ đang mặc"}
              </span>
              {stageProfileBg.decorEmoji && (
                <span aria-hidden="true" className="text-base">
                  {stageProfileBg.decorEmoji}
                </span>
              )}
            </div>

            <div className="flex flex-col items-center text-center">
              <motion.div
                key={`${effectiveShopGender}-${JSON.stringify(displayedCharacter)}`}
                initial={{ scale: 0.92, opacity: 0.75 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.22, ease: UX_SPRING }}
              >
                <AvatarCharacter
                  gender={effectiveShopGender}
                  equipped={displayedCharacter}
                  size="xl"
                  isPremium={isPremium}
                  allowPremiumItems={isPremium || isStaffFreeShop || hasPreview}
                />
              </motion.div>
              <div className="mt-3 text-sm font-bold">
                <StyledUserName
                  name={fullName || props.user.fullName}
                  effectKey={displayedCharacter.nameEffect}
                  isPremium={isPremium}
                  allowPremiumItems={isPremium || isStaffFreeShop || hasPreview}
                  showPremiumBadge={isPremium}
                  badgeSize="xs"
                  onDark={stageProfileBg.isDark}
                  className={
                    !isPremium &&
                    displayedCharacter.nameEffect === "name_none" &&
                    stageProfileBg.isDark
                      ? "[&>span:last-child]:!text-white"
                      : "justify-center"
                  }
                />
              </div>
              {savedPersonalSnapshot.nickname && (
                <div className="mt-1.5 flex justify-center">
                  <StudentNickname
                    nickname={savedPersonalSnapshot.nickname}
                    nicknameColor={savedPersonalSnapshot.nicknameColor}
                    nicknameSparkle={savedPersonalSnapshot.nicknameSparkle}
                    nicknameIcon={savedPersonalSnapshot.nicknameIcon}
                    isPremium={isPremium}
                    compact
                  />
                </div>
              )}
              <div
                className={`mt-0.5 text-xs ${
                  stageProfileBg.isDark ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {shop.gender === "FEMALE"
                  ? "Nhân vật Nữ"
                  : shop.gender === "UNSPECIFIED"
                  ? "Đang xem trước mẫu Nam · Chưa chọn giới tính"
                  : "Nhân vật Nam"}
              </div>
              {hasPreview && (
                <button
                  type="button"
                  data-testid="profile-reset-preview-btn"
                  onClick={() => {
                    setPreviewOverrides({});
                    showToast("Đã quay lại đồ đang mặc.", "ok", "Đồ đang mặc", {
                      key: "avatar-preview",
                    });
                  }}
                  className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                >
                  Quay lại đồ đang mặc
                </button>
              )}
            </div>

            <div className="w-full space-y-1.5">
              <div
                className={`text-[11px] font-bold uppercase text-center ${
                  stageProfileBg.isDark ? "text-slate-300" : "text-slate-500"
                }`}
              >
                Giới tính nhân vật
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(shopBusyKey)}
                  onClick={() =>
                    void handleShopAction({ action: "SET_GENDER", gender: "MALE" })
                  }
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                    shop.gender === "MALE"
                      ? "bg-blue-700 text-white shadow-2xs"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  👦 Nam
                </button>
                <button
                  type="button"
                  disabled={Boolean(shopBusyKey)}
                  onClick={() =>
                    void handleShopAction({
                      action: "SET_GENDER",
                      gender: "FEMALE",
                    })
                  }
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                    shop.gender === "FEMALE"
                      ? "bg-pink-600 text-white shadow-2xs"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  👧 Nữ
                </button>
              </div>
            </div>
          </div>

          {/* Cửa hàng theo từng danh mục, độ hiếm, mùa & Đồ của tôi */}
          <div className="min-w-0 space-y-3.5 rounded-2xl border border-slate-200 bg-white/95 p-4 sm:p-5 shadow-2xs">
            {/* Bộ lọc 2 hàng cân đối: hàng trên 3 danh mục bằng nhau, hàng dưới 2 nút lọc nhanh + số lượng */}
            <div
              data-testid="shop-filter-bar"
              className="space-y-2.5 border-b border-slate-100 pb-3"
            >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <AnimatedSelect<SlotFilter>
                  ariaLabel="Lọc theo mục"
                  size="sm"
                  value={activeSlot}
                  onChange={setActiveSlot}
                  className="col-span-2 w-full sm:col-span-1"
                  options={[
                    {
                      value: "ALL",
                      label: `🛍️ Mục: Tất cả (${fullCatalog.length})`,
                    },
                    ...SLOT_ORDER.map((slot) => {
                      const count = fullCatalog.filter((i) => i.slot === slot).length;
                      const meta = SLOT_META[slot];
                      return {
                        value: slot,
                        label: `${meta.emoji} ${meta.shortLabel} (${count})`,
                      };
                    }),
                  ]}
                />

                <AnimatedSelect<"ALL" | ItemRarity>
                  ariaLabel="Lọc theo độ hiếm"
                  size="sm"
                  value={rarityFilter}
                  onChange={setRarityFilter}
                  className="w-full"
                  options={RARITY_FILTER_OPTIONS.map((opt) => ({
                    value: opt.key,
                    label: opt.label,
                  }))}
                />

                <AnimatedSelect<"ALL" | SeasonKey>
                  ariaLabel="Lọc theo mùa"
                  size="sm"
                  value={seasonFilter}
                  onChange={(nextSeason) => {
                    setSeasonFilter(nextSeason);
                    if (
                      nextSeason !== "ALL" &&
                      activeSlot !== "ALL" &&
                      !fullCatalog.some(
                        (i) => i.season === nextSeason && i.slot === activeSlot
                      )
                    ) {
                      setActiveSlot("ALL");
                    }
                  }}
                  className="w-full"
                  options={[
                    { value: "ALL", label: "🎉 Mùa: Tất cả" },
                    ...SEASON_ORDER.map((sKey) => {
                      const sMeta = AVATAR_SEASON_META[sKey];
                      const isOpen = activeSeasonSet.has(sKey);
                      return {
                        value: sKey,
                        label: `${sMeta.emoji} ${sMeta.label.replace("Mùa ", "")} (${
                          isOpen ? "Đang mở" : "Đã khóa"
                        })`,
                      };
                    }),
                  ]}
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !onlyPremiumItems;
                      setOnlyPremiumItems(next);
                      if (next) {
                        setOnlyMyItems(false);
                        setActiveSlot("ALL");
                        setSeasonFilter("ALL");
                      }
                    }}
                    className={`inline-flex min-h-[38px] min-w-0 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition sm:w-auto ${
                      onlyPremiumItems
                        ? "border-amber-500 bg-gradient-to-r from-amber-500 to-yellow-400 text-amber-950 shadow-sm"
                        : "border-amber-300 bg-amber-50/80 text-amber-900 hover:border-amber-400 hover:bg-amber-100"
                    }`}
                  >
                    <span>👑 Chỉ Premium</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                        onlyPremiumItems
                          ? "bg-amber-950/15 text-amber-950"
                          : "bg-amber-200/80 text-amber-950"
                      }`}
                    >
                      {premiumItemsCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !onlyMyItems;
                      setOnlyMyItems(next);
                      if (next) {
                        setOnlyPremiumItems(false);
                        setActiveSlot("ALL");
                        setSeasonFilter("ALL");
                      }
                    }}
                    className={`inline-flex min-h-[38px] min-w-0 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition sm:w-auto ${
                      onlyMyItems
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                    }`}
                  >
                    <span>🎒 Đồ của tôi</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                        onlyMyItems
                          ? "bg-white/20 text-white"
                          : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {myItemsCount}
                    </span>
                  </button>
                </div>

                <span className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 sm:whitespace-nowrap">
                  <span>
                    Đang hiển thị{" "}
                    <strong className="tabular-nums text-slate-700">
                      {filteredItems.length}
                    </strong>{" "}
                    phụ kiện
                  </span>
                  {hasPreview && (
                    <button
                      type="button"
                      onClick={() =>
                        shopSectionRef.current?.scrollIntoView({
                          behavior: reduceMotion ? "auto" : "smooth",
                          block: "start",
                        })
                      }
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 lg:hidden"
                    >
                      👀 Xem nhân vật ↑
                    </button>
                  )}
                </span>
              </div>
            </div>

            {/* Banner ngữ cảnh gọn chỉ hiện khi lọc theo mùa / Đồ của tôi / có lọc phụ */}
            {(selectedSeasonMeta || hasSecondaryFilter) && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                  selectedSeasonMeta && !isSelectedSeasonOpen
                    ? "border-slate-200 bg-slate-50 text-slate-700"
                    : selectedSeasonMeta && isSelectedSeasonOpen
                    ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                    : "border-indigo-100 bg-indigo-50/60 text-indigo-900"
                }`}
              >
                <span className="min-w-0">
                  {selectedSeasonMeta ? (
                    <>
                      {selectedSeasonMeta.emoji}{" "}
                      <strong>{selectedSeasonMeta.label}</strong> (
                      {selectedSeasonMeta.windowLabel}):{" "}
                      {isSelectedSeasonOpen
                        ? "Đang mở bán — có thể đổi bằng Xu Chăm ngay."
                        : "Ngoài mùa nên tạm khóa đổi mới — ấn vào thẻ để mặc thử."}
                    </>
                  ) : onlyPremiumItems ? (
                    <>
                      👑 <strong>Vật phẩm Chỉ Premium</strong>: các phụ kiện độc
                      quyền đổi bằng <strong>Xu Chăm</strong> (
                      <strong>{filteredItems.length}</strong> món).{" "}
                      {isPremium
                        ? "Tài khoản Premium của bạn có thể đổi ngay bằng Xu Chăm."
                        : "Sinh viên thường có thể xem & mặc thử; cần tài khoản Premium để đổi."}
                    </>
                  ) : onlyMyItems ? (
                    <>
                      🎒 <strong>Đồ của tôi</strong>: hiển thị vật phẩm đã
                      đổi bằng Xu Chăm, mở theo mốc và đang mặc (
                      <strong>{filteredItems.length}</strong> món).
                    </>
                  ) : (
                    <>
                      Đang lọc theo{" "}
                      <strong>
                        {
                          RARITY_FILTER_OPTIONS.find(
                            (r) => r.key === rarityFilter
                          )?.label
                        }
                      </strong>{" "}
                      ({filteredItems.length} món).
                    </>
                  )}
                </span>
                {hasSecondaryFilter && (
                  <button
                    type="button"
                    onClick={resetSecondaryFilters}
                    className="shrink-0 rounded-md bg-white px-2.5 py-0.5 font-bold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
                  >
                    Đặt lại lọc
                  </button>
                )}
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                <span>
                  {onlyMyItems
                    ? "Chưa có vật phẩm nào trong Đồ của tôi khớp bộ lọc hiện tại."
                    : "Không có vật phẩm nào khớp với bộ lọc hiện tại."}
                </span>
                {hasSecondaryFilter && (
                  <button
                    type="button"
                    onClick={resetSecondaryFilters}
                    className="rounded-lg border border-indigo-200 bg-white px-3 py-1 font-bold text-indigo-700 hover:bg-indigo-50"
                  >
                    Đặt lại bộ lọc
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredItems.length > 4 && (
                  <div className="flex justify-end text-[11px]">
                    <span className="font-medium text-indigo-700">
                      Cuộn trong khung bên dưới để xem thêm ↕
                    </span>
                  </div>
                )}
                <div
                  ref={shopItemsScrollRef}
                  data-testid="shop-items-scroll-area"
                  className="max-h-[440px] sm:max-h-[500px] lg:max-h-[540px] overflow-y-auto overscroll-contain p-0.5 pr-1.5 pb-12 [scrollbar-width:thin]"
                >
                  <div className="grid grid-cols-1 gap-3 min-w-0 sm:grid-cols-2 pb-1">
                {filteredItems.map((item, idx) => {
                  const isEquipped = activeEquippedCharacter[item.slot] === item.key;
                  const isPreviewing = previewOverrides[item.slot] === item.key;
                  const milestoneState = item.milestone
                    ? shop.milestones?.[item.milestone]
                    : undefined;
                  const isMilestoneLocked =
                    !isStaffFreeShop &&
                    Boolean(item.milestone) &&
                    !milestoneState?.achieved;
                  const isOwned = isItemUnlocked(item);
                  const isPremiumLocked =
                    !isStaffFreeShop &&
                    Boolean(item.premiumOnly) &&
                    !isPremium;
                  const isSeasonClosed =
                    !isStaffFreeShop &&
                    !isOwned &&
                    Boolean(item.season) &&
                    !activeSeasonSet.has(item.season as SeasonKey);
                  const canAfford = shop.availableCoins >= item.priceCoins;
                  const missingCoins = Math.max(
                    0,
                    item.priceCoins - shop.availableCoins
                  );
                  const isBusy = shopBusyKey === item.key;
                  const rarityMeta = AVATAR_RARITY_META[item.rarity];
                  const seasonMeta = item.season
                    ? AVATAR_SEASON_META[item.season]
                    : null;
                  const milestoneMeta = item.milestone
                    ? AVATAR_MILESTONE_META[item.milestone]
                    : null;

                  return (
                    <StaggerCard
                      key={`${onlyMyItems ? "my" : "all"}-${seasonFilter}-${activeSlot}-${item.key}`}
                      index={idx}
                      delayStepMs={24}
                      className={`flex flex-col justify-between overflow-visible rounded-xl border p-3.5 transition ${
                        isPreviewing
                          ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200"
                          : isEquipped
                          ? "border-emerald-400 bg-emerald-50/70 hover:shadow-sm"
                          : item.premiumOnly
                          ? "border-amber-300 bg-gradient-to-br from-amber-50/70 via-white to-yellow-50/40 hover:border-amber-400 hover:shadow-sm"
                          : `${rarityMeta.borderClass} bg-white hover:border-indigo-300 hover:shadow-sm`
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleTogglePreview(item)}
                        aria-label={`${isPreviewing ? "Bỏ mặc thử" : "Mặc thử"} ${item.name}`}
                        className="w-full cursor-pointer rounded-lg text-left space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <div className="flex items-start gap-3">
                          <AvatarItemPreview
                            item={item}
                            gender={effectiveShopGender}
                            sampleName={fullName || props.user.fullName}
                          />

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
                              <h3 className="min-w-0 text-sm font-bold text-slate-900 leading-snug break-words">
                                {item.name}
                              </h3>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                  isStaffFreeShop
                                    ? "bg-indigo-100 text-indigo-800"
                                    : item.milestone
                                    ? "bg-amber-100 text-amber-900"
                                    : item.priceCoins === 0
                                    ? "bg-slate-100 text-slate-700"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                {isStaffFreeShop
                                  ? "Miễn phí"
                                  : item.milestone
                                  ? "Mốc học tập"
                                  : item.priceCoins === 0
                                  ? "Mặc định"
                                  : `${item.priceCoins} Xu`}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {item.premiumOnly && (
                                <PremiumBadge size="xs" label="Chỉ Premium" />
                              )}
                              <span
                                className={`rounded-full border px-2 py-0.2 text-[10px] font-bold ${rarityMeta.badgeClass}`}
                              >
                                {rarityMeta.label}
                              </span>
                              {activeSlot === "ALL" && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.2 text-[10px] font-semibold text-slate-700">
                                  {AVATAR_SLOT_LABELS[item.slot]}
                                </span>
                              )}
                              {seasonMeta && (
                                <span
                                  className={`rounded-full border px-2 py-0.2 text-[10px] font-bold ${seasonMeta.badgeClass}`}
                                >
                                  {seasonMeta.emoji}{" "}
                                  {seasonMeta.label.replace("Mùa ", "")} ·{" "}
                                  {activeSeasonSet.has(item.season as SeasonKey)
                                    ? "Đang mở"
                                    : "Ngoài mùa"}
                                </span>
                              )}
                            </div>

                            <p className="text-xs leading-relaxed text-slate-600 break-words">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        {milestoneMeta && !isStaffFreeShop && (
                          <div
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                              milestoneState?.achieved
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : isOwned
                                ? "border-blue-200 bg-blue-50 text-blue-900"
                                : "border-amber-200 bg-amber-50 text-amber-900"
                            }`}
                          >
                            <div className="font-bold">
                              {milestoneState?.achieved
                                ? "✓ Đã đạt điều kiện mở khóa"
                                : isOwned
                                ? "✓ Đã có trong tài khoản (chưa đạt mốc)"
                                : `🔒 Điều kiện: ${milestoneMeta.label}`}
                            </div>
                            <div>
                              Tiến độ:{" "}
                              <strong>
                                {milestoneState?.current ?? 0}/{milestoneMeta.target}
                              </strong>{" "}
                              {milestoneMeta.unit}
                            </div>
                            {!milestoneState?.achieved && isOwned && (
                              <div className="mt-0.5 text-[10.5px] font-medium text-blue-800">
                                {(() => {
                                  const src = shop.purchaseSources?.[item.key];
                                  if (src?.source === "PURCHASED") {
                                    return `Nguồn cấp: Đã đổi bằng ${src.pricePaid.toLocaleString("vi-VN")} Xu Chăm`;
                                  }
                                  return "Nguồn cấp: Đã được hệ thống/Admin cấp sẵn trong tài khoản";
                                })()}
                              </div>
                            )}
                          </div>
                        )}

                        {isSeasonClosed && seasonMeta && (
                          <div className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-700">
                            🔒 <strong>Đã khóa ngoài mùa</strong> — mở đổi từ{" "}
                            <strong>{seasonMeta.windowLabel}</strong>.
                          </div>
                        )}

                        {isPremiumLocked && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-[11px] text-amber-900">
                            {isOwned ? (
                              <>
                                ✓ <strong>Đã sở hữu (Tạm khóa — cần Premium)</strong> — Vật phẩm bạn đã đổi vẫn được giữ nguyên và sẽ mặc lại ngay khi tài khoản bật lại ★ Premium.
                              </>
                            ) : (
                              <>
                                👑 <strong>Chỉ Premium</strong> — Sinh viên thường có thể xem &amp; mặc thử, cần tài khoản Premium để đổi bằng{" "}
                                <strong>{item.priceCoins} Xu Chăm</strong>.
                              </>
                            )}
                          </div>
                        )}
                      </button>

                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        {isPreviewing ? (
                          <button
                            type="button"
                            onClick={() => handleTogglePreview(item)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-200"
                          >
                            👀 Đang mặc thử · Ấn để bỏ
                          </button>
                        ) : !isEquipped ? (
                          <button
                            type="button"
                            onClick={() => handleTogglePreview(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                          >
                            Mặc thử
                          </button>
                        ) : (
                          <span className="text-[11px] font-medium text-emerald-700/80">
                            Đang hiển thị
                          </span>
                        )}

                        {isEquipped ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                            <Check className="h-3.5 w-3.5" />
                            Đang mặc
                          </span>
                        ) : isPremiumLocked ? (
                          <button
                            type="button"
                            disabled
                            onClick={(e) => e.stopPropagation()}
                            title={
                              isOwned
                                ? "Vật phẩm đã mua được giữ nguyên, cần bật lại ★ Premium để trang bị"
                                : `Vật phẩm Chỉ Premium — đổi bằng ${item.priceCoins} Xu Chăm khi dùng tài khoản Premium`
                            }
                            className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 opacity-90"
                          >
                            <Lock className="h-3 w-3 shrink-0" />
                            <span>
                              {isOwned ? "Cần Premium để mặc" : "Chỉ Premium"}
                            </span>
                          </button>
                        ) : isOwned ? (
                          <button
                            type="button"
                            disabled={Boolean(shopBusyKey)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleShopAction({
                                action: "EQUIP",
                                itemKey: item.key,
                              });
                            }}
                            className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            {isBusy ? "Đang mặc..." : "Mặc ngay"}
                          </button>
                        ) : isMilestoneLocked ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
                            <Lock className="h-3 w-3" />
                            Chưa đạt mốc
                          </span>
                        ) : isSeasonClosed ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
                            <Lock className="h-3 w-3" />
                            Đã khóa (Ngoài mùa)
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(shopBusyKey) || !canAfford}
                            title={
                              canAfford
                                ? `Đổi "${item.name}" với giá ${item.priceCoins} Xu Chăm`
                                : `Cần ${item.priceCoins} Xu, hiện có ${shop.availableCoins} Xu`
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isStaffFreeShop && item.priceCoins > 0 && !item.milestone) {
                                setConfirmBuyItem(item);
                                return;
                              }
                              void handleShopAction({
                                action: "BUY",
                                itemKey: item.key,
                              });
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                              canAfford
                                ? "bg-amber-600 text-white hover:bg-amber-700"
                                : "bg-slate-100 text-slate-500 cursor-not-allowed"
                            }`}
                          >
                            {!canAfford && <Lock className="h-3 w-3" />}
                            <span>
                              {isBusy
                                ? "Đang đổi..."
                                : canAfford
                                ? `Đổi ${item.priceCoins} Xu`
                                : `Thiếu ${missingCoins} Xu`}
                            </span>
                          </button>
                        )}
                      </div>
                    </StaggerCard>
                  );
                })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. CHỈ SỐ HỌC TẬP & THỨ HẠNG (Lượt hôm nay, Điểm TB, Bài đã làm, Chuỗi học, Bảng Phong Thần, Xu Chăm) */}
      {isStudent ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="flex h-full flex-col justify-between rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 sm:p-4">
            <div className="text-[11px] font-bold text-sky-800 uppercase">
              Lượt làm hôm nay
            </div>
            <div
              data-testid="stat-today-attempts"
              className="mt-1 text-xl font-extrabold tabular-nums text-sky-950 sm:text-2xl"
            >
              {props.progress.todayAttemptsUsed ?? 0} lượt
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-sky-800 break-words">
              Hạn mức {props.progress.dailyLimitPerExam ?? (isPremium ? PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS : STANDARD_STUDENT_DAILY_MAX_ATTEMPTS)} lượt/ngày/bài (reset 00:00 VN) ·{" "}
              {props.progress.todayExamsAttemptedCount ?? 0} đề hôm nay
              {props.user.premiumSystemEnabled === false && !isPremium
                ? " · Chế độ Premium toàn web đang tắt"
                : ""}
            </div>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 sm:p-4">
            <div className="text-[11px] font-bold text-indigo-800 uppercase">
              Điểm trung bình
            </div>
            <div
              data-testid="stat-average-score"
              className="mt-1 text-xl font-extrabold tabular-nums text-indigo-950 sm:text-2xl"
            >
              {typeof props.progress.averageScore === "number"
                ? `${props.progress.averageScore}/10`
                : "Chưa có"}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-indigo-800 break-words">
              TB tất cả {props.progress.scoredAttemptsCount ?? 0} lượt đã chốt điểm (Phong Thần tính điểm cao nhất mỗi đề)
            </div>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 sm:p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-teal-800 uppercase">
              <BookOpen className="h-3.5 w-3.5 text-teal-600 shrink-0" />
              <span>Bài đã làm</span>
            </div>
            <div
              data-testid="stat-completed-exams"
              className="mt-1 text-xl font-extrabold tabular-nums text-teal-950 sm:text-2xl"
            >
              {props.progress.completedExamsCount ?? props.progress.completedAttemptsCount} bài
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-teal-800 break-words">
              {props.progress.completedAttemptsCount} lượt nộp · Giao{" "}
              {props.progress.assignedExamsCount ?? 0} đề
            </div>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 sm:p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-orange-800 uppercase">
              <Flame className="h-3.5 w-3.5 text-orange-600 shrink-0" />
              <span>Chuỗi học</span>
            </div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-orange-950 sm:text-2xl">
              {props.user.currentStreak.toLocaleString("vi-VN")} ngày
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-orange-800 break-words">
              Kỷ lục: {props.user.longestStreak} ngày liên tiếp
            </div>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 sm:p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 uppercase">
              <Trophy className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>Bảng Phong Thần</span>
            </div>
            <div className="mt-1 text-xl font-extrabold text-amber-950 sm:text-2xl">
              {props.myRank ? `Hạng #${props.myRank}` : "Chưa xếp hạng"}
            </div>
            {!showOnLeaderboard && (
              <div
                data-testid="profile-stat-hidden-leaderboard-badge"
                className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full bg-slate-200/90 px-2 py-0.5 text-[10px] font-bold text-slate-700"
              >
                <EyeOff className="h-3 w-3 shrink-0" />
                Đang ẩn tên công khai
              </div>
            )}
            <Link
              href="/leaderboard"
              className="mt-0.5 inline-block text-[11px] font-semibold text-amber-800 hover:underline"
            >
              Xem Bảng Phong Thần →
            </Link>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 sm:p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-800 uppercase">
              <Coins className="h-3.5 w-3.5 text-blue-600 shrink-0" />
              <span>Xu Chăm</span>
            </div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-blue-950 sm:text-2xl">
              {shop.availableCoins.toLocaleString("vi-VN")} Xu
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-blue-800 break-words">
              Học tập:{" "}
              {(
                shop.studyEarnedCoins ?? props.progress.totalDiligencePoints
              ).toLocaleString("vi-VN")}
              đ
              {(shop.premiumBonusCoins ?? 0) > 0 &&
                ` · Premium +${shop.premiumBonusCoins!.toLocaleString("vi-VN")}`}
              {(shop.adminBonusCoins ?? 0) > 0 &&
                ` · Tặng +${shop.adminBonusCoins!.toLocaleString("vi-VN")}`}{" "}
              · Hôm nay: {props.progress.todayDiligencePoints}/100đ
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 min-w-0 sm:grid-cols-3">
          <div className="min-w-0 rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
            <div className="text-xs font-bold text-blue-800 uppercase">
              Vai trò hệ thống
            </div>
            <div className="mt-1 text-xl font-extrabold text-blue-950">
              {props.user.role === "ADMIN" ? "Quản trị viên" : "Giảng viên"}
            </div>
            <div className="text-[11px] text-blue-700">
              Tài khoản đang hoạt động
            </div>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
            <div className="text-xs font-bold text-indigo-800 uppercase">
              Bài kiểm tra phụ trách
            </div>
            <div className="mt-1 text-xl font-extrabold text-indigo-950">
              {props.managedExamsCount ?? 0} bài
            </div>
            <Link
              href={props.user.role === "ADMIN" ? "/admin/exams" : "/teacher/exams"}
              className="text-[11px] font-semibold text-indigo-700 hover:underline"
            >
              Quản lý bài kiểm tra →
            </Link>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="text-xs font-bold text-amber-800 uppercase">
              Kho phụ kiện nhân vật
            </div>
            <div className="mt-1 text-xl font-extrabold text-amber-950">
              Mở khóa 100% (Miễn phí)
            </div>
            <div className="text-[11px] text-amber-800">
              Quyền ưu tiên Giảng viên / Admin — dùng trang trí nhân vật hiển thị trên hệ thống
            </div>
          </div>
        </div>
      )}

      {/* 5. THÀNH TÍCH & HOẠT ĐỘNG GẦN ĐÂY (gộp Huy hiệu, Bằng khen, Lịch sử gần đây ngay dưới thẻ thống kê) */}
      {isStudent && (
        <section
          data-testid="profile-achievements-hub"
          className="w-full min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-5"
        >
          {/* Huy hiệu & Thành tích */}
          <div data-testid="profile-badges-card" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600 shrink-0" />
                <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                  Huy hiệu &amp; Thành tích
                </h2>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                {STREAK_MILESTONES.filter((m) => props.user.longestStreak >= m).length}/
                {STREAK_MILESTONES.length} mốc chuỗi
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 min-w-0 md:grid-cols-2">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3.5 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Huy hiệu chuỗi ngày học
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {STREAK_MILESTONES.map((m) => {
                      const unlocked = props.user.longestStreak >= m;
                      return (
                        <span
                          key={m}
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            unlocked
                              ? "bg-emerald-600 text-white"
                              : "border border-slate-200 bg-white text-slate-400"
                          }`}
                        >
                          🔥 {m} ngày
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3.5 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Huy hiệu Bảng Phong Thần tháng
                  </div>
                  {props.awards.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {props.awards.slice(0, 3).map((aw) => (
                        <span
                          key={aw.id}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900"
                        >
                          🏆 Top {aw.rank} · {aw.monthKey}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-slate-500">
                      Chưa có huy hiệu Bảng Phong Thần tháng — hãy giữ chuỗi học và điểm cao nhé!
                    </span>
                  )}
                </div>
              </div>

              {unlockedMilestoneEntries.length > 0 && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Huy hiệu cột mốc học tập
                  </div>
                  <div className="grid grid-cols-1 gap-2 min-w-0 sm:grid-cols-2 lg:grid-cols-3">
                    {unlockedMilestoneEntries.map((m) => (
                      <div
                        key={m.key}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          m.progress.achieved
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : "border-slate-200 bg-white text-slate-500"
                        }`}
                      >
                        <span className="min-w-0 break-words">
                          {m.progress.achieved ? "🏅" : "○"} {m.meta.label}
                        </span>
                        <span className="shrink-0 tabular-nums font-bold">
                          {m.progress.current}/{m.meta.target}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bằng khen Online đã đạt */}
          {props.awards.length > 0 && (
            <div className="border-t border-slate-200/80 pt-4 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
                <Award className="h-4 w-4 text-amber-600 shrink-0" />
                <span>Bằng khen Online đã đạt</span>
              </h3>
              <div className="flex flex-wrap gap-2.5">
                {props.awards.map((aw) => (
                  <div
                    key={aw.id}
                    className="rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-2.5 text-xs"
                  >
                    <div className="font-bold text-amber-900">
                      Hạng {aw.rank} · Tháng {aw.monthKey}
                    </div>
                    <div className="text-slate-700">
                      Mốc chốt/tạm tính tháng {aw.monthKey}:{" "}
                      <strong>{aw.diligencePoints.toLocaleString("vi-VN")}</strong> Điểm Chăm (+{aw.bonusPoints}đ cộng học phần)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lịch sử làm bài gần đây (chia riêng theo từng lớp học) */}
          <div className="border-t border-slate-200/80 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                Lịch sử làm bài gần đây
              </h3>
              <Link
                href="/student/history"
                className="shrink-0 whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline"
              >
                Xem đầy đủ →
              </Link>
            </div>

            {historyGroups.length > 0 ? (
              <div className="space-y-2.5">
                <div
                  data-testid="profile-current-classes"
                  role="tablist"
                  aria-label="Chọn lớp để xem lịch sử làm bài"
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="text-xs font-semibold text-slate-600">
                    Lớp:
                  </span>
                  {historyGroups.map((group) => {
                    const isActive = activeHistoryGroup?.key === group.key;
                    return (
                      <button
                        key={group.key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls={`profile-history-panel-${group.key}`}
                        data-testid={`profile-history-tab-${group.code}`}
                        onClick={() => setSelectedHistoryClassKey(group.key)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          isActive
                            ? "border-blue-700 bg-blue-700 text-white shadow-2xs"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                        }`}
                      >
                        <span>{group.code}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none ${
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-slate-200/80 text-slate-600"
                          }`}
                        >
                          {group.totalCount}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeHistoryGroup && (
                  <div
                    id={`profile-history-panel-${activeHistoryGroup.key}`}
                    role="tabpanel"
                    data-testid="profile-history-panel"
                    className="rounded-xl border border-slate-200/80 bg-slate-50/40 px-3.5 py-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2 text-xs">
                      <span className="min-w-0 break-words font-semibold text-slate-700">
                        {activeHistoryGroup.isOther
                          ? activeHistoryGroup.name
                          : activeHistoryGroup.name &&
                            activeHistoryGroup.name !== activeHistoryGroup.code
                          ? `${activeHistoryGroup.code} — ${activeHistoryGroup.name}`
                          : activeHistoryGroup.code}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-500">
                        {activeHistoryGroup.totalCount === 0
                          ? "Chưa có lượt nộp"
                          : activeHistoryGroup.totalCount >
                            activeHistoryGroup.attempts.length
                          ? `${activeHistoryGroup.attempts.length}/${activeHistoryGroup.totalCount} lượt gần nhất`
                          : `${activeHistoryGroup.totalCount} lượt nộp`}
                      </span>
                    </div>

                    {activeHistoryGroup.attempts.length === 0 ? (
                      <p className="py-2 text-xs text-slate-500">
                        {activeHistoryGroup.isOther
                          ? "Bạn chưa nộp bài kiểm tra nào trong mục này."
                          : `Bạn chưa nộp bài kiểm tra nào trong lớp ${activeHistoryGroup.code}.`}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/70 text-xs sm:text-sm">
                        {activeHistoryGroup.attempts.map((a) => (
                          <div
                            key={a.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-1"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-slate-900 break-words">
                                {a.examTitle}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {a.language} ·{" "}
                                {a.submittedAt
                                  ? new Date(a.submittedAt).toLocaleString(
                                      "vi-VN",
                                      {
                                        timeZone: "Asia/Ho_Chi_Minh",
                                      }
                                    )
                                  : ""}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-3">
                              <span className="whitespace-nowrap font-bold text-blue-700">
                                {a.waitingEssayFinalization
                                  ? "Chờ chốt Tự luận"
                                  : a.score !== null
                                  ? `${a.score}/10`
                                  : "—"}
                              </span>
                              <Link
                                href={`/student/attempts/${a.id}/result`}
                                className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                Kết quả
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <p
                  data-testid="profile-current-classes"
                  className="text-xs font-medium text-slate-600"
                >
                  Lớp: <strong className="text-slate-900">Chưa xếp lớp</strong>
                </p>
                <p className="text-xs text-slate-500">
                  Bạn chưa nộp bài kiểm tra nào.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Hộp xác nhận trước khi trừ Xu Chăm */}
      <AnimatedModal
        open={Boolean(confirmBuyItem)}
        onClose={() => {
          if (!shopBusyKey) setConfirmBuyItem(null);
        }}
        maxWidthClass="max-w-md"
      >
        {confirmBuyItem && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận đổi vật phẩm bằng Xu Chăm
              </h3>
              <p className="text-xs text-slate-500">
                100% dùng Xu Chăm tích lũy từ học tập (không thu tiền thật). Đổi
                xong nhân vật sẽ mặc ngay.
              </p>
            </div>

            <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
              <AvatarItemPreview
                item={confirmBuyItem}
                gender={effectiveShopGender}
                sampleName={fullName || props.user.fullName}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  {confirmBuyItem.name}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {confirmBuyItem.premiumOnly && (
                    <PremiumBadge size="xs" label="Chỉ Premium" />
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.2 text-[10px] font-bold ${
                      AVATAR_RARITY_META[confirmBuyItem.rarity].badgeClass
                    }`}
                  >
                    {AVATAR_RARITY_META[confirmBuyItem.rarity].label}
                  </span>
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.2 text-[10px] font-semibold text-slate-700">
                    {AVATAR_SLOT_LABELS[confirmBuyItem.slot]}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {confirmBuyItem.description}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
              <div className="flex items-center justify-between text-slate-700">
                <span>Xu Chăm hiện có:</span>
                <strong className="tabular-nums">
                  {shop.availableCoins.toLocaleString("vi-VN")} Xu
                </strong>
              </div>
              <div className="flex items-center justify-between text-rose-700">
                <span>Số Xu sẽ trừ:</span>
                <strong className="tabular-nums">
                  -{confirmBuyItem.priceCoins.toLocaleString("vi-VN")} Xu
                </strong>
              </div>
              <div className="flex items-center justify-between border-t border-amber-200 pt-1.5 text-amber-950">
                <span className="font-semibold">Xu Chăm còn lại:</span>
                <strong className="tabular-nums">
                  {Math.max(
                    0,
                    shop.availableCoins - confirmBuyItem.priceCoins
                  ).toLocaleString("vi-VN")}{" "}
                  Xu
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(shopBusyKey)}
                onClick={() => setConfirmBuyItem(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(shopBusyKey)}
                onClick={() =>
                  void handleShopAction({
                    action: "BUY",
                    itemKey: confirmBuyItem.key,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {shopBusyKey === confirmBuyItem.key && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>
                  {shopBusyKey === confirmBuyItem.key
                    ? "Đang đổi..."
                    : `Xác nhận đổi ${confirmBuyItem.priceCoins} Xu`}
                </span>
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>
    </div>
  );
}
