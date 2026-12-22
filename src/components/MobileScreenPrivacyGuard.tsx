"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, ShieldAlert } from "lucide-react";

type ShieldMode = "exam" | "result" | "review";
type ShieldReason =
  | "hidden"
  | "blur"
  | "pagehide"
  | "bfcache"
  | "printscreen"
  | null;

const MODE_COPY: Record<
  ShieldMode,
  {
    title: string;
    resumeLabel: string;
    defaultSubtitle: string;
  }
> = {
  exam: {
    title: "Nội dung bài thi đang được tạm che",
    resumeLabel: "Chạm để tiếp tục làm bài",
    defaultSubtitle:
      "Hệ thống tự động che mờ và ẩn đề khi bạn chuyển ứng dụng, kéo thanh thông báo hoặc rời màn hình để hạn chế chụp/quay đề.",
  },
  result: {
    title: "Nội dung kết quả đang được tạm che",
    resumeLabel: "Chạm để xem lại kết quả",
    defaultSubtitle:
      "Hệ thống tự động che mờ câu hỏi và đáp án khi bạn rời ứng dụng hoặc mất tiêu điểm để bảo vệ ngân hàng đề.",
  },
  review: {
    title: "Nội dung ôn tập đang được tạm che",
    resumeLabel: "Chạm để tiếp tục ôn tập",
    defaultSubtitle:
      "Hệ thống tự động che mờ thẻ câu hỏi khi bạn rời ứng dụng hoặc mất tiêu điểm để bảo vệ nội dung học tập.",
  },
};

const WATERMARK_TILES = Array.from({ length: 18 }, (_, i) => i);

/**
 * Lá chắn quyền riêng tư màn hình cho học sinh (điện thoại & máy tính):
 * - Gắn dấu mờ (watermark) tĩnh chứa mã tài khoản, hoàn toàn không dùng JS lặp hay gọi API.
 * - Tự động che mờ + ẩn tức thì vùng đề `[data-protected-print="true"]` khi mất tiêu điểm,
 *   chuyển ứng dụng, khóa màn hình, vào khay đa nhiệm, quay lại từ bộ nhớ đệm (bfcache)
 *   hoặc nhấn phím PrintScreen (bàn phím rời).
 * - Không chạm đến luồng giáo viên/Admin, không tắt animation/pet và không cản việc gõ tự luận.
 */
export function MobileScreenPrivacyGuard({
  watermarkText,
  mode,
}: {
  watermarkText: string;
  mode: ShieldMode;
}) {
  const [shielded, setShielded] = useState(false);
  const [reason, setReason] = useState<ShieldReason>(null);

  const activateShield = useCallback((nextReason: ShieldReason) => {
    // Gắn class ngay đồng bộ trong cùng tick sự kiện để kịp che trước khi hệ điều hành chụp ảnh thu nhỏ app switcher.
    document.body.classList.add("fbu-screen-shield-active");
    setReason(nextReason);
    setShielded(true);
  }, []);

  const resumeContent = useCallback(() => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "hidden"
    ) {
      return;
    }
    document.body.classList.remove("fbu-screen-shield-active");
    setShielded(false);
    setReason(null);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        activateShield("hidden");
      }
    };

    const handlePageHide = () => {
      activateShield("pagehide");
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        activateShield("bfcache");
      }
    };

    const handleBlur = () => {
      activateShield("blur");
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "PrintScreen" || event.code === "PrintScreen") {
        event.preventDefault();
        try {
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText("").catch(() => {});
          }
        } catch {
          // Bỏ qua nếu trình duyệt không cấp quyền ghi clipboard
        }
        activateShield("printscreen");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("keydown", handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      document.body.classList.remove("fbu-screen-shield-active");
    };
  }, [activateShield]);

  const copy = MODE_COPY[mode];
  const label = watermarkText.trim() || "Learn on FBU";

  return (
    <>
      <div
        aria-hidden="true"
        data-screen-watermark="true"
        data-testid="screen-watermark"
        className="pointer-events-none fixed inset-0 z-[45] grid grid-cols-2 content-between gap-y-8 overflow-hidden p-4 select-none sm:grid-cols-3"
      >
        {WATERMARK_TILES.map((idx) => (
          <span
            key={idx}
            className="flex items-center justify-center whitespace-nowrap -rotate-24 text-center text-[11px] font-bold tracking-wider text-slate-900/[0.06] sm:text-xs dark:text-white/[0.075]"
          >
            {label}
          </span>
        ))}
      </div>

      {shielded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.title}
          data-screen-shield-overlay="true"
          data-testid="screen-privacy-shield"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/95 p-5 text-white"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
              <ShieldAlert className="h-6 w-6" />
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-bold text-white">{copy.title}</h2>
              <p className="text-sm leading-relaxed text-slate-200">
                {reason === "printscreen"
                  ? "Phát hiện phím chụp màn hình (PrintScreen). Nội dung đề đã được tạm che để bảo vệ dữ liệu."
                  : reason === "bfcache"
                  ? "Bạn vừa quay lại trang từ lịch sử ứng dụng. Vui lòng xác nhận để hiển thị lại nội dung."
                  : copy.defaultSubtitle}
              </p>
              <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                Giới hạn trình duyệt: web không thể chặn hoàn toàn chụp hoặc quay
                màn hình ở cấp hệ điều hành điện thoại, nên hệ thống tự che nội
                dung khi rời trang và gắn mã tài khoản ({label}) để chống phát
                tán.
              </p>
            </div>

            <button
              type="button"
              data-testid="screen-privacy-resume-button"
              onClick={resumeContent}
              className="inline-flex min-h-[48px] w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-500 active:scale-[0.98]"
            >
              <Eye className="h-4 w-4 shrink-0" />
              <span>{copy.resumeLabel}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
