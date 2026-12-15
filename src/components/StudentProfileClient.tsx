"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gender, Role } from "@prisma/client";
import { motion } from "framer-motion";
import {
  Award,
  Camera,
  Check,
  Coins,
  Flame,
  Loader2,
  Lock,
  Save,
  Sparkles,
  Trophy,
} from "lucide-react";
import { getInitials } from "@/lib/auth/password";
import { STREAK_MILESTONES } from "@/lib/gamification";
import {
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
  SeasonKey,
  isSeasonActive,
} from "@/lib/avatar-shop";
import { AvatarCharacter, StyledUserName } from "./AvatarCharacter";
import { StaggerCard, UX_SPRING } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";

interface ShopState {
  totalEarnedCoins: number;
  spentCoins: number;
  availableCoins: number;
  staffFreeUnlock?: boolean;
  gender: Gender;
  equippedCharacter: EquippedCharacter;
  unlockedKeys: string[];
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
    reduceMotion?: boolean;
    role: Role;
    gender: Gender;
    avatarUrl: string | null;
    currentStreak: number;
    longestStreak: number;
    classes: string[];
  };
  initialShop: ShopState;
  managedExamsCount?: number;
  progress: {
    todayDiligencePoints: number;
    totalDiligencePoints: number;
    completedAttemptsCount: number;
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
  }>;
}

type BrowseMode = "CATEGORY" | "SEASON";
type SlotFilter = "ALL" | AvatarSlot;
type StatusFilter = "ALL" | "OWNED" | "UNOWNED" | "AFFORDABLE";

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
  hint: string;
  dotClass: string;
  activeClass: string;
}> = [
  {
    key: "ALL",
    label: "Tất cả",
    hint: "Mọi độ hiếm",
    dotClass: "bg-slate-400",
    activeClass: "border-slate-900 bg-slate-900 text-white",
  },
  {
    key: "COMMON",
    label: "Thường",
    hint: "20–50 Xu",
    dotClass: "bg-slate-400",
    activeClass: "border-slate-700 bg-slate-700 text-white",
  },
  {
    key: "FINE",
    label: "Đẹp",
    hint: "80–150 Xu",
    dotClass: "bg-sky-500",
    activeClass: "border-sky-600 bg-sky-600 text-white",
  },
  {
    key: "RARE",
    label: "Hiếm",
    hint: "200–300 Xu",
    dotClass: "bg-purple-500",
    activeClass: "border-purple-600 bg-purple-600 text-white",
  },
  {
    key: "MYTHIC",
    label: "Cực hiếm",
    hint: "Mở theo mốc học",
    dotClass: "bg-amber-500",
    activeClass: "border-amber-600 bg-amber-600 text-white",
  },
];

const STATUS_FILTER_OPTIONS: Array<{
  key: StatusFilter;
  label: string;
}> = [
  { key: "ALL", label: "Tất cả" },
  { key: "OWNED", label: "Đã có" },
  { key: "UNOWNED", label: "Chưa có" },
  { key: "AFFORDABLE", label: "Đủ Xu" },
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
  const { showToast } = useToast();
  const isStudent = props.user.role === "STUDENT";

  const [fullName, setFullName] = useState(props.user.fullName);
  const [username, setUsername] = useState(props.user.username);
  const [email, setEmail] = useState(props.user.email || "");
  const [reduceMotion, setReduceMotion] = useState(
    Boolean(props.user.reduceMotion)
  );
  const [togglingMotion, setTogglingMotion] = useState(false);
  const [gender, setGender] = useState<Gender>(props.user.gender || "MALE");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(props.user.avatarUrl);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const [shop, setShop] = useState<ShopState>(props.initialShop);
  const [browseMode, setBrowseMode] = useState<BrowseMode>("CATEGORY");
  const [activeSlot, setActiveSlot] = useState<SlotFilter>("hat");
  const [activeSeason, setActiveSeason] = useState<SeasonKey>(
    () =>
      props.initialShop.activeSeasons?.[0] ??
      SEASON_ORDER.find((s) => isSeasonActive(s)) ??
      "CHRISTMAS"
  );
  const [rarityFilter, setRarityFilter] = useState<"ALL" | ItemRarity>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [previewOverrides, setPreviewOverrides] = useState<
    Partial<EquippedCharacter>
  >({});
  const [shopBusyKey, setShopBusyKey] = useState<string | null>(null);

  async function handleAvatarUpload(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Vui lòng chọn file ảnh (JPG, PNG, WebP).", "err");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setAvatarUrl(canvas.toDataURL("image/jpeg", 0.82));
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
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reduceMotion: nextValue }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReduceMotion(!nextValue);
        applyDomAndNotify(!nextValue);
        showToast(data.error || "Không thể đổi chế độ hiệu ứng.", "err");
        return;
      }
      showToast(
        nextValue
          ? "Đã tắt hiệu ứng chuyển động cho riêng tài khoản này."
          : "Đã bật lại hiệu ứng chuyển động cho tài khoản này.",
        "ok"
      );
      router.refresh();
    } catch {
      setReduceMotion(!nextValue);
      applyDomAndNotify(!nextValue);
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setTogglingMotion(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username,
          email: email.trim(),
          reduceMotion,
          gender,
          avatarUrl,
          ...(newPassword.trim()
            ? { currentPassword, newPassword: newPassword.trim() }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu hồ sơ.", "err");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      showToast(data.message || "Đã cập nhật hồ sơ!", "ok");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối khi lưu hồ sơ.", "err");
    } finally {
      setSaving(false);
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
        totalEarnedCoins: data.totalEarnedCoins,
        spentCoins: data.spentCoins,
        availableCoins: data.availableCoins,
        staffFreeUnlock: Boolean(data.staffFreeUnlock),
        gender: data.gender,
        equippedCharacter: data.equippedCharacter,
        unlockedKeys: data.unlockedKeys,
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
            return next;
          });
        }
      }
      if (data.gender) {
        setGender(data.gender);
      }
      showToast(data.message || "Đã cập nhật nhân vật!", "ok");
      router.refresh();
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
  const unlockedKeySet = new Set(shop.unlockedKeys);

  const isItemUnlocked = (item: AvatarShopItem) =>
    isStaffFreeShop ||
    (item.priceCoins === 0 && !item.milestone) ||
    unlockedKeySet.has(item.key);

  const isItemBuyableNow = (item: AvatarShopItem) => {
    if (isItemUnlocked(item)) return false;
    if (item.milestone) return Boolean(shop.milestones?.[item.milestone]?.achieved);
    if (item.season && !activeSeasonSet.has(item.season)) return false;
    return shop.availableCoins >= item.priceCoins;
  };

  // Giai đoạn 1: xác định phạm vi theo chế độ duyệt (Danh mục hoặc Bộ theo mùa)
  const scopeItems =
    browseMode === "SEASON"
      ? fullCatalog.filter((item) => item.season === activeSeason)
      : activeSlot === "ALL"
      ? fullCatalog
      : fullCatalog.filter((item) => item.slot === activeSlot);

  const rarityCounts: Record<"ALL" | ItemRarity, number> = {
    ALL: scopeItems.length,
    COMMON: 0,
    FINE: 0,
    RARE: 0,
    MYTHIC: 0,
  };
  for (const item of scopeItems) {
    rarityCounts[item.rarity] += 1;
  }

  // Giai đoạn 2: lọc theo độ hiếm + trạng thái và sắp xếp hợp lý
  const filteredItems = scopeItems
    .filter((item) => {
      if (rarityFilter !== "ALL" && item.rarity !== rarityFilter) {
        return false;
      }
      if (statusFilter === "OWNED" && !isItemUnlocked(item)) {
        return false;
      }
      if (statusFilter === "UNOWNED" && isItemUnlocked(item)) {
        return false;
      }
      if (statusFilter === "AFFORDABLE" && !isItemBuyableNow(item)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (browseMode === "SEASON" || activeSlot === "ALL") {
        const slotDiff = SLOT_SORT_RANK[a.slot] - SLOT_SORT_RANK[b.slot];
        if (slotDiff !== 0) return slotDiff;
      } else {
        const defaultDiff = Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault));
        if (defaultDiff !== 0) return defaultDiff;
      }
      const rarityDiff = RARITY_SORT_RANK[a.rarity] - RARITY_SORT_RANK[b.rarity];
      if (rarityDiff !== 0) return rarityDiff;
      return a.priceCoins - b.priceCoins;
    });

  const hasSecondaryFilter = rarityFilter !== "ALL" || statusFilter !== "ALL";
  const resetSecondaryFilters = () => {
    setRarityFilter("ALL");
    setStatusFilter("ALL");
  };
  const handleTogglePreview = (item: AvatarShopItem) => {
    setPreviewOverrides((prev) => {
      if (prev[item.slot] === item.key) {
        const next = { ...prev };
        delete next[item.slot];
        return next;
      }
      if (shop.equippedCharacter[item.slot] === item.key) {
        if (item.slot in prev) {
          const next = { ...prev };
          delete next[item.slot];
          return next;
        }
        return prev;
      }
      return { ...prev, [item.slot]: item.key };
    });
  };
  const activeRarityMeta = RARITY_FILTER_OPTIONS.find(
    (opt) => opt.key === rarityFilter
  );
  const selectedSeasonMeta = AVATAR_SEASON_META[activeSeason];
  const isSelectedSeasonOpen = activeSeasonSet.has(activeSeason);
  const effectiveShopGender = shop.gender === "FEMALE" ? "FEMALE" : "MALE";
  const displayedCharacter: EquippedCharacter = {
    ...shop.equippedCharacter,
    ...previewOverrides,
  };
  const hasPreview = Object.keys(previewOverrides).length > 0;
  const stageProfileBg =
    AVATAR_PROFILE_BG_STYLES[displayedCharacter.profileBg] ||
    AVATAR_PROFILE_BG_STYLES.bg_none;
  const equippedProfileBg =
    AVATAR_PROFILE_BG_STYLES[shop.equippedCharacter.profileBg] ||
    AVATAR_PROFILE_BG_STYLES.bg_none;

  return (
    <div className="space-y-6">
      {/* Thẻ tổng quan */}
      {isStudent ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-orange-800 uppercase">
              <Flame className="h-4 w-4 text-orange-600" />
              Chuỗi ngày học
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-orange-950">
              {props.user.currentStreak.toLocaleString("vi-VN")} ngày
            </div>
            <div className="text-[11px] text-orange-800">
              Kỷ lục: {props.user.longestStreak} ngày liên tiếp
            </div>
          </div>

          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
            <div className="text-xs font-bold text-blue-800 uppercase">
              Xu Chăm khả dụng (ảo)
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-blue-950">
              {shop.availableCoins.toLocaleString("vi-VN")} Xu
            </div>
            <div className="text-[11px] text-blue-800">
              Tổng tích lũy: {shop.totalEarnedCoins}đ · Hôm nay:{" "}
              {props.progress.todayDiligencePoints}/100đ
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-800 uppercase">
              <Trophy className="h-4 w-4 text-amber-600" />
              Bảng Phong Thần
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-950">
              {props.myRank ? `Hạng #${props.myRank}` : "Chưa xếp hạng"}
            </div>
            <Link
              href="/leaderboard"
              className="text-[11px] font-semibold text-amber-800 hover:underline"
            >
              Xem Bảng Phong Thần →
            </Link>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="text-xs font-bold text-emerald-800 uppercase">
              Huy hiệu chuỗi học
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {STREAK_MILESTONES.map((m) => {
                const unlocked = props.user.longestStreak >= m;
                return (
                  <span
                    key={m}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      unlocked
                        ? "bg-emerald-600 text-white"
                        : "bg-white text-slate-400 border border-slate-200"
                    }`}
                  >
                    🔥 {m} ngày
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
            <div className="text-xs font-bold text-blue-800 uppercase">
              Vai trò hệ thống
            </div>
            <div className="mt-1 text-xl font-extrabold text-blue-950">
              {props.user.role === "ADMIN" ? "Quản trị viên" : "Giảng viên"}
            </div>
            <div className="text-[11px] text-blue-700 font-mono">
              Mã tài khoản: {props.user.username}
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

      {/* Nhân vật hoạt họa & Cửa hàng Xu Chăm (KHÔNG TIỀN THẬT) */}
      <section
        className={`rounded-2xl border p-4 sm:p-6 shadow-sm space-y-5 transition-colors ${
          equippedProfileBg.cardClass !== "border-slate-200 bg-white"
            ? `${equippedProfileBg.cardClass}`
            : "border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/70"
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b pb-4 ${
            equippedProfileBg.isDark
              ? "border-white/15"
              : "border-indigo-100"
          }`}
        >
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-bold text-indigo-900">
              <Sparkles className="h-3.5 w-3.5" />
              Nhân vật hoạt họa &amp; Cửa hàng Xu Chăm (100% từ học tập · Không thu tiền)
            </div>
            <h2
              className={`mt-1.5 text-lg font-bold ${
                equippedProfileBg.isDark ? "text-white" : "text-slate-900"
              }`}
            >
              Tùy chỉnh nhân vật {effectiveShopGender === "FEMALE" ? "Nữ" : "Nam"} &amp; Đổi phụ kiện
            </h2>
            <p
              className={`text-xs ${
                equippedProfileBg.isDark ? "text-slate-200" : "text-slate-600"
              }`}
            >
              {isStudent
                ? "Nhân vật cùng phụ kiện, khung và hiệu ứng tên của bạn sẽ hiện trực tiếp trên Bảng Phong Thần. Tuyệt đối chỉ dùng Xu Chăm tích từ học tập."
                : "Giảng viên và Quản trị viên được mở khóa miễn phí toàn bộ phụ kiện nhân vật để hiển thị trên hồ sơ cá nhân."}
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 shadow-2xs">
            <Coins className="h-5 w-5 text-amber-600" />
            <div>
              <div className="text-[11px] font-bold uppercase text-amber-800">
                {isStaffFreeShop ? "Đặc quyền tài khoản" : "Xu Chăm hiện có"}
              </div>
              <div className="text-lg font-extrabold text-amber-950 tabular-nums">
                {isStaffFreeShop
                  ? "Mở khóa miễn phí"
                  : `${shop.availableCoins.toLocaleString("vi-VN")} Xu`}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[268px_1fr] lg:items-start">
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
                {hasPreview ? "👀 Đang xem trước" : "✓ Đồ đang mặc"}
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
                />
              </motion.div>
              <div className="mt-3 text-sm font-bold">
                <StyledUserName
                  name={fullName || props.user.fullName}
                  effectKey={displayedCharacter.nameEffect}
                  className={
                    displayedCharacter.nameEffect === "name_none" &&
                    stageProfileBg.isDark
                      ? "[&>span:last-child]:!text-white"
                      : ""
                  }
                />
              </div>
              <div
                className={`mt-0.5 text-xs ${
                  stageProfileBg.isDark ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {shop.gender === "FEMALE"
                  ? "Nhân vật Nữ"
                  : shop.gender === "UNSPECIFIED"
                  ? "Mẫu Nam (chưa chọn)"
                  : "Nhân vật Nam"}
              </div>
              {hasPreview && (
                <button
                  type="button"
                  onClick={() => setPreviewOverrides({})}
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
                    shop.gender === "MALE" || shop.gender === "UNSPECIFIED"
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

          {/* Cửa hàng theo từng danh mục, độ hiếm & bộ theo mùa */}
          <div className="min-w-0 space-y-3.5 rounded-2xl border border-slate-200 bg-white/95 p-4 sm:p-5 shadow-2xs">
            {/* Thanh điều hướng cấp 1: Chọn chế độ duyệt & Lọc trạng thái */}
            <div className="flex flex-col gap-2.5 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Chế độ duyệt cửa hàng"
                className="inline-flex self-start rounded-xl bg-slate-100 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={browseMode === "CATEGORY"}
                  onClick={() => {
                    setBrowseMode("CATEGORY");
                    setRarityFilter("ALL");
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    browseMode === "CATEGORY"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  🗂️ Danh mục
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={browseMode === "SEASON"}
                  onClick={() => {
                    setBrowseMode("SEASON");
                    setRarityFilter("ALL");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    browseMode === "SEASON"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>🎉 Bộ theo mùa</span>
                  {activeSeasonSet.size > 0 && (
                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700">
                      {activeSeasonSet.size} mở
                    </span>
                  )}
                </button>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl bg-slate-100/80 p-1 sm:self-auto">
                {STATUS_FILTER_OPTIONS.filter(
                  (opt) => !(isStaffFreeShop && opt.key === "AFFORDABLE")
                ).map((opt) => {
                  const selected = statusFilter === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setStatusFilter(opt.key)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        selected
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bộ chọn chính theo chế độ: Lưới 10 mục cân đối hoặc 4 thẻ Bộ theo mùa */}
            {browseMode === "CATEGORY" ? (
              <div className="flex gap-1.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible sm:pb-0">
                {(() => {
                  const totalAll = fullCatalog.length;
                  const ownedAll = fullCatalog.filter(isItemUnlocked).length;
                  const isAllSelected = activeSlot === "ALL";
                  return (
                    <button
                      type="button"
                      onClick={() => setActiveSlot("ALL")}
                      className={`flex min-w-[104px] shrink-0 flex-col justify-between gap-1 rounded-xl border px-2.5 py-2 text-left transition sm:min-w-0 ${
                        isAllSelected
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span aria-hidden="true" className="text-sm leading-none">
                          🛍️
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                            isAllSelected
                              ? "bg-white/20 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isStaffFreeShop ? totalAll : `${ownedAll}/${totalAll}`}
                        </span>
                      </div>
                      <span className="truncate text-[11px] font-bold leading-tight">
                        Tất cả mục
                      </span>
                    </button>
                  );
                })()}

                {SLOT_ORDER.map((slot) => {
                  const itemsInSlot = fullCatalog.filter((i) => i.slot === slot);
                  const totalCount = itemsInSlot.length;
                  const ownedCount = itemsInSlot.filter(isItemUnlocked).length;
                  const isSelected = activeSlot === slot;
                  const meta = SLOT_META[slot];
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setActiveSlot(slot)}
                      className={`flex min-w-[104px] shrink-0 flex-col justify-between gap-1 rounded-xl border px-2.5 py-2 text-left transition sm:min-w-0 ${
                        isSelected
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span aria-hidden="true" className="text-sm leading-none">
                          {meta.emoji}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isStaffFreeShop ? totalCount : `${ownedCount}/${totalCount}`}
                        </span>
                      </div>
                      <span className="truncate text-[11px] font-bold leading-tight">
                        {meta.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {SEASON_ORDER.map((sKey) => {
                    const sMeta = AVATAR_SEASON_META[sKey];
                    const isOpen = activeSeasonSet.has(sKey);
                    const selected = activeSeason === sKey;
                    const countInSeason = fullCatalog.filter(
                      (i) => i.season === sKey
                    ).length;
                    return (
                      <button
                        key={sKey}
                        type="button"
                        onClick={() => setActiveSeason(sKey)}
                        className={`flex flex-col justify-between gap-1 rounded-xl border p-2.5 text-left transition ${
                          selected
                            ? isOpen
                              ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                              : "border-slate-800 bg-slate-800 text-white shadow-sm"
                            : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span aria-hidden="true" className="text-base leading-none">
                            {sMeta.emoji}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                              selected
                                ? "bg-white/20 text-white"
                                : isOpen
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {isOpen ? "Đang mở" : "Đã khóa"}
                          </span>
                        </div>
                        <div className="text-xs font-bold leading-snug">
                          {sMeta.label.replace("Mùa ", "")}
                        </div>
                        <div
                          className={`text-[10px] ${
                            selected ? "text-white/85" : "text-slate-500"
                          }`}
                        >
                          {sMeta.windowLabel} · {countInSeason} món
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                    isSelectedSeasonOpen
                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  <span>
                    {selectedSeasonMeta.emoji}{" "}
                    <strong>{selectedSeasonMeta.label}</strong> (
                    {selectedSeasonMeta.windowLabel}):{" "}
                    {isSelectedSeasonOpen
                      ? "Đang mở bán — có thể đổi bằng Xu Chăm ngay hôm nay."
                      : "Hiện ngoài mùa nên tạm khóa đổi mới — bạn vẫn có thể ấn trực tiếp vào món đồ để mặc thử."}
                  </span>
                </div>
              </div>
            )}

            {/* Thanh lọc phụ: Độ hiếm cân 1 hàng 5 cột gọn gàng */}
            <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-2 md:flex-row md:items-center md:gap-2">
              <span className="shrink-0 text-[11px] font-bold text-slate-500">
                Độ hiếm:
              </span>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 md:grid md:flex-1 md:grid-cols-5 md:overflow-visible md:pb-0">
                {RARITY_FILTER_OPTIONS.map((opt) => {
                  const count = rarityCounts[opt.key];
                  const selected = rarityFilter === opt.key;
                  const dimmed = count === 0 && opt.key !== "ALL" && !selected;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      title={opt.hint}
                      onClick={() => setRarityFilter(opt.key)}
                      className={`inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-[11px] font-bold transition md:px-1.5 ${
                        selected
                          ? `${opt.activeClass} shadow-2xs`
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      } ${dimmed ? "opacity-45" : ""}`}
                    >
                      {opt.key !== "ALL" && (
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            selected ? "bg-white/90" : opt.dotClass
                          }`}
                        />
                      )}
                      <span>{opt.label}</span>
                      <span
                        className={`text-[10px] tabular-nums ${
                          selected ? "text-white/85" : "text-slate-400"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {hasSecondaryFilter && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-1.5 text-[11px] text-indigo-900">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold">Đang lọc:</span>
                  {rarityFilter !== "ALL" && activeRarityMeta && (
                    <span className="rounded-md bg-white px-2 py-0.5 font-bold text-slate-700 ring-1 ring-slate-200">
                      {activeRarityMeta.label} · {activeRarityMeta.hint}
                    </span>
                  )}
                  {statusFilter !== "ALL" && (
                    <span className="rounded-md bg-white px-2 py-0.5 font-bold text-slate-700 ring-1 ring-slate-200">
                      {STATUS_FILTER_OPTIONS.find((o) => o.key === statusFilter)?.label}
                    </span>
                  )}
                  <span className="text-indigo-700/80">
                    ({filteredItems.length} món)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetSecondaryFilters}
                  className="rounded-md bg-white px-2.5 py-0.5 font-bold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
                >
                  Đặt lại lọc
                </button>
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                <span>
                  Không có vật phẩm nào khớp với{" "}
                  {browseMode === "SEASON"
                    ? selectedSeasonMeta.label
                    : activeSlot === "ALL"
                    ? "Tất cả mục"
                    : AVATAR_SLOT_LABELS[activeSlot]}
                  {" "}và bộ lọc hiện tại.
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
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredItems.map((item, idx) => {
                  const isEquipped = shop.equippedCharacter[item.slot] === item.key;
                  const isPreviewing = previewOverrides[item.slot] === item.key;
                  const milestoneState = item.milestone
                    ? shop.milestones?.[item.milestone]
                    : undefined;
                  const isMilestoneLocked =
                    !isStaffFreeShop &&
                    Boolean(item.milestone) &&
                    !milestoneState?.achieved;
                  const isUnlocked = isItemUnlocked(item);
                  const isSeasonClosed =
                    !isStaffFreeShop &&
                    !isUnlocked &&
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
                      key={`${browseMode}-${activeSeason}-${activeSlot}-${item.key}`}
                      index={idx}
                      delayStepMs={24}
                      onClick={() => handleTogglePreview(item)}
                      className={`flex cursor-pointer select-none flex-col justify-between rounded-xl border p-3.5 transition ${
                        isPreviewing
                          ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200"
                          : isEquipped
                          ? "border-emerald-400 bg-emerald-50/70 hover:shadow-sm"
                          : `${rarityMeta.borderClass} bg-white hover:border-indigo-300 hover:shadow-sm`
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-slate-300"
                                style={{ backgroundColor: item.accentColor }}
                              />
                              <h3 className="text-sm font-bold text-slate-900 leading-snug">
                                {item.name}
                              </h3>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded-full border px-2 py-0.2 text-[10px] font-bold ${rarityMeta.badgeClass}`}
                              >
                                {rarityMeta.label}
                              </span>
                              {(browseMode === "SEASON" || activeSlot === "ALL") && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.2 text-[10px] font-semibold text-slate-700">
                                  {AVATAR_SLOT_LABELS[item.slot]}
                                </span>
                              )}
                              {seasonMeta && (
                                <span
                                  className={`rounded-full border px-2 py-0.2 text-[10px] font-bold ${seasonMeta.badgeClass}`}
                                >
                                  {seasonMeta.emoji} {seasonMeta.label.replace("Mùa ", "")} ·{" "}
                                  {activeSeasonSet.has(item.season as SeasonKey)
                                    ? "Đang mở"
                                    : "Ngoài mùa"}
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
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

                        <p className="text-xs text-slate-600">
                          {item.description}
                        </p>

                        {milestoneMeta && !isStaffFreeShop && (
                          <div
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                              milestoneState?.achieved
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-amber-200 bg-amber-50 text-amber-900"
                            }`}
                          >
                            <div className="font-bold">
                              {milestoneState?.achieved
                                ? "✓ Đã đạt điều kiện mở khóa"
                                : `🔒 Điều kiện: ${milestoneMeta.label}`}
                            </div>
                            <div>
                              Tiến độ:{" "}
                              <strong>
                                {milestoneState?.current ?? 0}/{milestoneMeta.target}
                              </strong>{" "}
                              {milestoneMeta.unit}
                            </div>
                          </div>
                        )}

                        {isSeasonClosed && seasonMeta && (
                          <div className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-700">
                            🔒 <strong>Đã khóa ngoài mùa</strong> — mở đổi từ{" "}
                            <strong>{seasonMeta.windowLabel}</strong>.
                          </div>
                        )}
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        {isPreviewing ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                            👀 Đang mặc thử · Ấn để bỏ
                          </span>
                        ) : !isEquipped ? (
                          <span className="text-[11px] text-slate-400">
                            Ấn thẻ để mặc thử
                          </span>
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
                        ) : isUnlocked ? (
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
                            onClick={(e) => {
                              e.stopPropagation();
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
                                : `Thiếu ${missingCoins} Xu (có ${shop.availableCoins}/${item.priceCoins})`}
                            </span>
                          </button>
                        )}
                      </div>
                    </StaggerCard>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Form chỉnh sửa thông tin cá nhân */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
      >
        <h2 className="text-lg font-bold text-slate-900">
          Chỉnh sửa thông tin cá nhân
        </h2>

        <div className="flex flex-wrap items-center gap-4">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={fullName}
              className="h-16 w-16 rounded-full object-cover ring-2 ring-blue-200"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-700 text-lg font-bold text-white">
              {getInitials(fullName)}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <Camera className="h-4 w-4" />
              <span>Chọn ảnh đại diện</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handleAvatarUpload(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </label>
            {avatarUrl && (
              <button
                type="button"
                onClick={() => setAvatarUrl(null)}
                className="ml-2 text-xs font-semibold text-red-600 hover:underline"
              >
                Xóa ảnh
              </button>
            )}
            <p className="text-[11px] text-slate-500">
              {isStudent
                ? `Lớp hiện tại: ${
                    props.user.classes.join(", ") || "Chưa xếp lớp"
                  }`
                : `Tài khoản ${
                    props.user.role === "ADMIN" ? "Quản trị viên" : "Giảng viên"
                  } Learn on FBU`}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Họ và tên *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {isStudent ? "Mã sinh viên (MSSV) *" : "Mã tài khoản"}
            </label>
            <input
              type="text"
              required
              minLength={2}
              disabled={!isStudent}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Email nhận thông báo Gmail (duyệt TK, bài mới, nhắc hết hạn)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sinhvien@gmail.com"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Tắt hiệu ứng chuyển động (Animation)
              </div>
              <div className="text-[11px] text-slate-500">
                Giảm giật lag trên máy yếu — giữ nguyên toàn bộ nội dung &amp; bố cục.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reduceMotion}
              disabled={togglingMotion}
              onClick={() => void handleToggleReduceMotion()}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                reduceMotion
                  ? "bg-blue-700 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {reduceMotion ? "Đang TẮT hiệu ứng" : "Đang BẬT"}
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mật khẩu hiện tại (chỉ nhập nếu muốn đổi mật khẩu)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Để trống nếu không đổi mật khẩu"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mật khẩu mới (tối thiểu 6 ký tự)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nhập mật khẩu mới..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Lưu thay đổi hồ sơ</span>
          </button>
        </div>
      </form>

      {/* Bằng khen cá nhân & Lịch sử bài làm (chỉ Học sinh) */}
      {isStudent && props.awards.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Award className="h-5 w-5 text-amber-600" />
            Bằng khen Online đã đạt
          </h2>
          <div className="flex flex-wrap gap-3">
            {props.awards.map((aw) => (
              <div
                key={aw.id}
                className="rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs"
              >
                <div className="font-bold text-amber-900">
                  Hạng {aw.rank} · Tháng {aw.monthKey}
                </div>
                <div className="text-slate-700">
                  {aw.diligencePoints} Điểm Chăm (+{aw.bonusPoints}đ cộng học phần)
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {isStudent && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-slate-900">
              Lịch sử làm bài gần đây
            </h2>
            <Link
              href="/student/history"
              className="shrink-0 whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline"
            >
              Xem đầy đủ →
            </Link>
          </div>
          {props.recentAttempts.length === 0 ? (
            <p className="text-xs text-slate-500">Bạn chưa nộp bài kiểm tra nào.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs sm:text-sm">
              {props.recentAttempts.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900">
                      {a.examTitle}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {a.language} ·{" "}
                      {a.submittedAt
                        ? new Date(a.submittedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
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
                      className="whitespace-nowrap rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Kết quả
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
