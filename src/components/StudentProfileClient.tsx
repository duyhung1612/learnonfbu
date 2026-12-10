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
  AVATAR_SHOP_CATALOG,
  AVATAR_SLOT_LABELS,
  AvatarShopItem,
  AvatarSlot,
  EquippedCharacter,
} from "@/lib/avatar-shop";
import { AvatarCharacter } from "./AvatarCharacter";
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

const SLOT_ORDER: AvatarSlot[] = ["hat", "hair", "face", "outfit", "shoes", "pet"];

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
  const [activeSlot, setActiveSlot] = useState<AvatarSlot>("hat");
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
      setShop({
        totalEarnedCoins: data.totalEarnedCoins,
        spentCoins: data.spentCoins,
        availableCoins: data.availableCoins,
        staffFreeUnlock: Boolean(data.staffFreeUnlock),
        gender: data.gender,
        equippedCharacter: data.equippedCharacter,
        unlockedKeys: data.unlockedKeys,
        catalog: data.catalog || AVATAR_SHOP_CATALOG,
      });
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

  const slotItems = (shop.catalog || AVATAR_SHOP_CATALOG).filter(
    (item) => item.slot === activeSlot
  );
  const isStaffFreeShop = !isStudent || Boolean(shop.staffFreeUnlock);
  const effectiveShopGender = shop.gender === "FEMALE" ? "FEMALE" : "MALE";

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
      <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/70 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-bold text-indigo-900">
              <Sparkles className="h-3.5 w-3.5" />
              Nhân vật hoạt họa cá nhân &amp; Cửa hàng Xu Chăm (100% miễn phí)
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-slate-900">
              Tùy chỉnh nhân vật {effectiveShopGender === "FEMALE" ? "Nữ" : "Nam"} &amp; Đổi phụ kiện
            </h2>
            <p className="text-xs text-slate-600">
              {isStudent
                ? "Nhân vật của bạn sẽ xuất hiện nổi bật trên Bục vinh danh Top 3 Bảng Phong Thần. Chỉ dùng Xu Chăm tích được từ học tập (tuyệt đối không thu tiền thật)."
                : "Giảng viên và Quản trị viên được mở khóa miễn phí toàn bộ phụ kiện nhân vật để hiển thị đại diện trên hồ sơ cá nhân."}
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 shadow-2xs">
            <Coins className="h-5 w-5 text-amber-600" />
            <div>
              <div className="text-[11px] font-bold uppercase text-amber-800">
                {isStaffFreeShop ? "Đặc quyền tài khoản" : "Xu Chăm hiện có"}
              </div>
              <div className="text-lg font-extrabold text-amber-950">
                {isStaffFreeShop ? "Mở khóa miễn phí" : `${shop.availableCoins} Xu`}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          {/* Xem trước nhân vật + Chọn giới tính */}
          <div className="flex flex-col items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <div className="flex flex-col items-center">
              <motion.div
                key={`${effectiveShopGender}-${JSON.stringify(shop.equippedCharacter)}`}
                initial={{ scale: 0.9, opacity: 0.7 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.25, ease: UX_SPRING }}
              >
                <AvatarCharacter
                  gender={effectiveShopGender}
                  equipped={shop.equippedCharacter}
                  size="xl"
                />
              </motion.div>
              <div className="mt-2 text-sm font-bold text-slate-900">
                {fullName || props.user.fullName}
              </div>
              <div className="text-xs text-slate-500">
                {shop.gender === "FEMALE"
                  ? "Nhân vật Nữ"
                  : shop.gender === "UNSPECIFIED"
                  ? "Mẫu Nam (chưa chọn)"
                  : "Nhân vật Nam"}
              </div>
            </div>

            <div className="w-full space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-slate-500 text-center">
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
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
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
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  👧 Nữ
                </button>
              </div>
            </div>
          </div>

          {/* Cửa hàng theo từng danh mục */}
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {SLOT_ORDER.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setActiveSlot(slot)}
                  className={`relative isolate whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    activeSlot === slot
                      ? "text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-indigo-50"
                  }`}
                >
                  {activeSlot === slot && (
                    <motion.span
                      layoutId="avatar-shop-tab"
                      transition={{ type: "spring", stiffness: 440, damping: 32 }}
                      className="absolute inset-0 -z-10 rounded-xl bg-indigo-700 shadow-2xs"
                    />
                  )}
                  {AVATAR_SLOT_LABELS[slot]}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {slotItems.map((item, idx) => {
                const isEquipped = shop.equippedCharacter[item.slot] === item.key;
                const isUnlocked =
                  item.priceCoins === 0 || shop.unlockedKeys.includes(item.key);
                const canAfford = shop.availableCoins >= item.priceCoins;
                const isBusy = shopBusyKey === item.key;

                return (
                  <StaggerCard
                    key={`${activeSlot}-${item.key}`}
                    index={idx}
                    delayStepMs={35}
                    className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                      isEquipped
                        ? "border-emerald-400 bg-emerald-50/70"
                        : "border-slate-200 bg-white hover:shadow-sm"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-block h-3 w-3 rounded-full ring-1 ring-slate-300"
                            style={{ backgroundColor: item.accentColor }}
                          />
                          <h3 className="text-sm font-bold text-slate-900">
                            {item.name}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {item.description}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isStaffFreeShop
                            ? "bg-indigo-100 text-indigo-800"
                            : item.priceCoins === 0
                            ? "bg-slate-100 text-slate-700"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {isStaffFreeShop
                          ? "Miễn phí"
                          : item.priceCoins === 0
                          ? "Mặc định"
                          : `${item.priceCoins} Xu`}
                      </span>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 flex justify-end">
                      {isEquipped ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                          <Check className="h-3.5 w-3.5" />
                          Đang mặc
                        </span>
                      ) : isUnlocked ? (
                        <button
                          type="button"
                          disabled={Boolean(shopBusyKey)}
                          onClick={() =>
                            void handleShopAction({
                              action: "EQUIP",
                              itemKey: item.key,
                            })
                          }
                          className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                        >
                          {isBusy ? "Đang mặc..." : "Mặc ngay"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(shopBusyKey) || !canAfford}
                          onClick={() =>
                            void handleShopAction({
                              action: "BUY",
                              itemKey: item.key,
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                            canAfford
                              ? "bg-amber-600 text-white hover:bg-amber-700"
                              : "bg-slate-100 text-slate-400 cursor-not-allowed"
                          }`}
                        >
                          {!canAfford && <Lock className="h-3 w-3" />}
                          <span>
                            {isBusy
                              ? "Đang đổi..."
                              : canAfford
                              ? `Đổi ${item.priceCoins} Xu`
                              : `Thiếu ${item.priceCoins - shop.availableCoins} Xu`}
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
