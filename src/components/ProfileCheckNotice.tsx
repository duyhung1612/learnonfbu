"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Role } from "@prisma/client";
import {
  AlertCircle,
  ArrowRight,
  Headset,
  Loader2,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import { clearSavedPendingOrderStorage } from "@/lib/pending-order-storage";
import { resolveMessengerChatHref, resolveZaloChatHref } from "@/lib/cskh";
import { useScrollLock } from "@/lib/scroll-lock";

export interface ProfileCheckNoticeProps {
  user: {
    id: string;
    role: Role;
    fullName: string;
    username: string;
  } | null;
  needsProfileCheck: boolean;
  profileCheckVersion: number;
  hasInProgressAttempt: boolean;
  supportConfig: {
    enabled: boolean;
    messengerUrl: string;
    zaloPhone: string;
  };
}

function isAuthOrSystemBypassPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/account/password" ||
    pathname === "/forbidden"
  );
}

function isProfilePagePath(pathname: string): boolean {
  return (
    pathname === "/student/profile" ||
    pathname.startsWith("/student/profile/") ||
    pathname === "/profile" ||
    pathname.startsWith("/profile/")
  );
}

function isActiveExamAttemptPath(pathname: string): boolean {
  return /^\/student\/attempts\/[^/]+$/.test(pathname);
}

function isAttemptResultPath(pathname: string): boolean {
  return /^\/student\/attempts\/[^/]+\/result\/?$/.test(pathname);
}

export function ProfileCheckNotice({
  user,
  needsProfileCheck,
  profileCheckVersion,
  hasInProgressAttempt,
  supportConfig,
}: ProfileCheckNoticeProps) {
  const pathname = usePathname() || "";
  const [completedKey, setCompletedKey] = useState<string | null>(null);
  const [attemptClearedForUser, setAttemptClearedForUser] = useState<
    string | null
  >(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [dismissingStaff, setDismissingStaff] = useState(false);
  const [showFallbackSupport, setShowFallbackSupport] = useState(false);

  const currentRoundKey = user ? `${user.id}:${profileCheckVersion}` : null;
  const isCompletedLocally = Boolean(
    currentRoundKey && completedKey === currentRoundKey
  );
  const isInProgressActive = Boolean(
    user &&
      hasInProgressAttempt &&
      attemptClearedForUser !== user.id &&
      !isAttemptResultPath(pathname)
  );

  // Lắng nghe sự kiện hoàn thành kiểm tra thông tin cá nhân & sự kiện nộp bài thi
  useEffect(() => {
    if (!user) return;
    const onCompleted = (event: Event) => {
      const detail = (event as CustomEvent<{ version?: number }>)?.detail;
      const version =
        typeof detail?.version === "number"
          ? detail.version
          : profileCheckVersion;
      if (version >= profileCheckVersion) {
        setCompletedKey(`${user.id}:${profileCheckVersion}`);
      }
    };
    const onAttemptSubmitted = () => {
      setAttemptClearedForUser(user.id);
    };
    window.addEventListener("fbu-profile-review-completed", onCompleted);
    window.addEventListener("fbu-attempt-submitted", onAttemptSubmitted);
    return () => {
      window.removeEventListener("fbu-profile-review-completed", onCompleted);
      window.removeEventListener("fbu-attempt-submitted", onAttemptSubmitted);
    };
  }, [user, profileCheckVersion]);

  const shouldShow =
    Boolean(user) &&
    needsProfileCheck &&
    !isCompletedLocally &&
    !isAuthOrSystemBypassPath(pathname) &&
    !isProfilePagePath(pathname);

  const isStudent = user?.role === "STUDENT";
  const showBlockingStudentModal =
    shouldShow &&
    isStudent &&
    !isActiveExamAttemptPath(pathname) &&
    !isInProgressActive;

  const showStaffGentleBanner =
    shouldShow && !isStudent && !isActiveExamAttemptPath(pathname);

  const modalCardRef = useRef<HTMLDivElement | null>(null);
  // Khóa cuộn nền dùng chung (an toàn cả khi mở popup CSKH chồng lên modal này)
  useScrollLock(showBlockingStudentModal, {
    containerRef: modalCardRef,
  });

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // vẫn chuyển về trang đăng nhập để thoát an toàn
    } finally {
      clearSavedPendingOrderStorage();
      window.location.assign("/login");
    }
  }

  function handleOpenSupport() {
    if (supportConfig.enabled) {
      window.dispatchEvent(new Event("fbu-cskh-open-modal"));
      return;
    }
    setShowFallbackSupport((prev) => !prev);
  }

  async function handleDismissStaffBanner() {
    if (dismissingStaff || !currentRoundKey) return;
    setDismissingStaff(true);
    try {
      const res = await fetch("/api/profile/confirm-review", {
        method: "POST",
        credentials: "same-origin",
      });
      if (res.ok) {
        setCompletedKey(currentRoundKey);
        window.dispatchEvent(
          new CustomEvent("fbu-profile-review-completed", {
            detail: { version: profileCheckVersion },
          })
        );
      }
    } catch {
      // Nếu mất mạng thì giữ nguyên banner để người dùng bấm lại sau
    } finally {
      setDismissingStaff(false);
    }
  }

  if (!user || (!showBlockingStudentModal && !showStaffGentleBanner)) {
    return null;
  }

  if (showStaffGentleBanner) {
    return (
      <div
        role="status"
        data-testid="staff-profile-check-banner"
        className="no-print border-b border-amber-200 bg-amber-50/95 px-4 py-2.5 text-amber-950"
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-xs sm:text-[13px]">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <p className="min-w-0 leading-snug">
              <strong>Nhắc nhẹ:</strong> Vui lòng kiểm tra lại họ tên, Gmail,
              ngành học và SĐT Zalo trong trang cá nhân để hỗ trợ tài khoản khi
              cần.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/profile?review=1#personal-info-section"
              data-testid="staff-profile-check-link"
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-amber-700"
            >
              <span>Kiểm tra</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              disabled={dismissingStaff}
              onClick={() => void handleDismissStaffBanner()}
              data-testid="staff-profile-check-dismiss"
              aria-label="Đóng nhắc nhở"
              title="Đóng nhắc nhở cho đợt này"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-amber-300 bg-white text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
            >
              {dismissingStaff ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <X className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const zalo = resolveZaloChatHref(supportConfig.zaloPhone);
  const messenger = resolveMessengerChatHref(supportConfig.messengerUrl);

  return (
    <div
      data-testid="profile-check-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-check-modal-title"
      aria-describedby="profile-check-modal-desc"
      onClick={(e) => {
        // Không cho tắt thông báo khi bấm ra ngoài
        e.stopPropagation();
      }}
      className="fbu-modal-backdrop no-print fixed inset-0 z-[85] flex items-center justify-center overflow-hidden overscroll-contain bg-slate-950/70 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div
        ref={modalCardRef}
        data-testid="profile-check-modal-card"
        data-scroll-lock-surface="true"
        className="fbu-modal-panel w-full min-w-0 max-w-md max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl border border-blue-200 bg-white p-5 sm:p-6 shadow-2xl space-y-5"
      >
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/25">
            <ShieldCheck className="h-7 w-7" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              Thông báo quan trọng · Learn on FBU
            </span>
            <h2
              id="profile-check-modal-title"
              className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-[22px]"
            >
              Kiểm tra thông tin cá nhân
            </h2>
            <p
              id="profile-check-modal-desc"
              className="text-sm leading-relaxed text-slate-700"
            >
              Vui lòng kiểm tra lại họ tên, Gmail, ngành học và số điện thoại
              Zalo để Learn on FBU hỗ trợ tài khoản khi cần. Ngành học và SĐT
              Zalo không bắt buộc nhập.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-slate-800">
            {user.fullName}
          </span>
          <span className="shrink-0 rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 ring-1 ring-slate-200">
            {user.username}
          </span>
        </div>

        <div className="space-y-2.5">
          <Link
            href="/student/profile?review=1#personal-info-section"
            data-testid="profile-check-go-btn"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-4 py-3 text-sm font-extrabold text-white shadow-md shadow-blue-700/20 transition hover:from-blue-800 hover:to-indigo-700 active:scale-[0.98]"
          >
            <span>Vào trang cá nhân kiểm tra</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>

          <p className="text-center text-[11px] font-medium text-slate-500">
            Vui lòng vào trang cá nhân bấm lưu hoặc xác nhận “Thông tin của tôi
            đã đúng” để tiếp tục học tập.
          </p>
        </div>

        <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="profile-check-support-btn"
              onClick={handleOpenSupport}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-blue-50 hover:border-blue-200 hover:text-blue-800"
            >
              <Headset className="h-4 w-4 shrink-0" />
              <span>Liên hệ CSKH</span>
            </button>

            <button
              type="button"
              disabled={loggingOut}
              data-testid="profile-check-logout-btn"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
            >
              {loggingOut ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4 shrink-0" />
              )}
              <span>{loggingOut ? "Đang thoát..." : "Đăng xuất"}</span>
            </button>
          </div>

          {showFallbackSupport && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-slate-700 space-y-1.5">
              <div className="font-bold text-blue-900">
                Kênh hỗ trợ Learn on FBU
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={zalo.zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-lg bg-[#0068FF] px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  Zalo: {zalo.digits}
                </a>
                <a
                  href={messenger.chatHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-lg bg-[#0084FF] px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  Messenger CSKH
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
