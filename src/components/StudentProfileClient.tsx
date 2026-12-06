"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, Camera, Flame, Loader2, Save, Trophy } from "lucide-react";
import { STREAK_MILESTONES } from "@/lib/gamification";
import { useToast } from "./ToastProvider";

interface ProfileProps {
  user: {
    id: string;
    fullName: string;
    username: string;
    avatarUrl: string | null;
    currentStreak: number;
    longestStreak: number;
    classes: string[];
  };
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

export function StudentProfileClient(props: ProfileProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [fullName, setFullName] = useState(props.user.fullName);
  const [username, setUsername] = useState(props.user.username);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(props.user.avatarUrl);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username,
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

  return (
    <div className="space-y-6">
      {/* Thẻ gamification tổng quan */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-orange-800 uppercase">
            <Flame className="h-4 w-4 text-orange-600" />
            Chuỗi ngày học
          </div>
          <div className="mt-1 text-2xl font-extrabold text-orange-950">
            {props.user.currentStreak} ngày
          </div>
          <div className="text-[11px] text-orange-800">
            Kỷ lục: {props.user.longestStreak} ngày liên tiếp
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="text-xs font-bold text-blue-800 uppercase">
            Điểm Chăm tích lũy
          </div>
          <div className="mt-1 text-2xl font-extrabold text-blue-950">
            {props.progress.totalDiligencePoints}đ
          </div>
          <div className="text-[11px] text-blue-800">
            Hôm nay: {props.progress.todayDiligencePoints} / 100 điểm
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
              {fullName.trim().slice(0, 2).toUpperCase()}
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
              Lớp hiện tại: {props.user.classes.join(", ") || "Chưa xếp lớp"}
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
              Mã sinh viên (MSSV) *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase outline-none focus:border-blue-600"
            />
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

      {/* Bằng khen cá nhân & Lịch sử bài làm */}
      {props.awards.length > 0 && (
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900">
            Lịch sử làm bài gần đây
          </h2>
          <Link
            href="/student/history"
            className="text-xs font-semibold text-blue-700 hover:underline"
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
                <div>
                  <div className="font-semibold text-slate-900">{a.examTitle}</div>
                  <div className="text-[11px] text-slate-500">
                    {a.language} ·{" "}
                    {a.submittedAt
                      ? new Date(a.submittedAt).toLocaleString("vi-VN")
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-blue-700">
                    {a.waitingEssayFinalization
                      ? "Chờ GV chốt Tự luận"
                      : a.score !== null
                      ? `${a.score}/10`
                      : "—"}
                  </span>
                  <Link
                    href={`/student/attempts/${a.id}/result`}
                    className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    Kết quả
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
