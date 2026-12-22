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
  | "os_shortcut"
  | "screenshot_shortcut"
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
    resumeLabel: "Nhấn / Chạm để tiếp tục làm bài",
    defaultSubtitle:
      "Hệ thống tự động che kín đề ngay khi phát hiện phím tắt chụp màn hình, rời cửa sổ, chuyển ứng dụng hoặc kéo thanh thông báo.",
  },
  result: {
    title: "Nội dung kết quả đang được tạm che",
    resumeLabel: "Nhấn / Chạm để xem lại kết quả",
    defaultSubtitle:
      "Hệ thống tự động che kín câu hỏi và đáp án ngay khi phát hiện phím tắt chụp màn hình, rời cửa sổ hoặc chuyển ứng dụng.",
  },
  review: {
    title: "Nội dung ôn tập đang được tạm che",
    resumeLabel: "Nhấn / Chạm để tiếp tục ôn tập",
    defaultSubtitle:
      "Hệ thống tự động che kín thẻ câu hỏi ngay khi phát hiện phím tắt chụp màn hình, rời cửa sổ hoặc chuyển ứng dụng.",
  },
};

const WATERMARK_TILES = Array.from({ length: 24 }, (_, i) => i);

/**
 * Lá chắn quyền riêng tư màn hình cho học sinh (máy tính & điện thoại):
 * - Gắn sẵn lớp phủ che kín trong DOM, bật/tắt tức thì bằng CSS class `body.fbu-screen-shield-active`
 *   (không chờ React re-render) để kịp che ngay trong khung hình kế tiếp (<1ms).
 * - Kích hoạt trước khi OS chụp hình khi nhấn phím Windows/Meta (trên Windows/Linux trước khi ấn đủ Win+Shift+S,
 *   Win+G, Win+Alt+R, Win+PrtScn), Cmd+Shift (trên Mac trước khi ấn 3/4/5/S), Ctrl+Shift+S, PrintScreen,
 *   cùng các sự kiện blur / visibilitychange / pagehide / pageshow(bfcache).
 * - Hiển thị dấu mờ (watermark) rõ hơn trên cả nền Sáng, Bảo vệ mắt (kem) và Tối để truy vết nếu bị chụp ngoài trình duyệt.
 * - Không thêm API lặp, không tắt animation/pet, không chặn gõ tự luận, không gắn lên trang Giáo viên/Admin.
 */
export function MobileScreenPrivacyGuard({
  watermarkText,
  mode,
}: {
  watermarkText: string;
  mode: ShieldMode;
}) {
  const [reason, setReason] = useState<ShieldReason>(null);

  const activateShield = useCallback((nextReason: ShieldReason) => {
    document.body.classList.add("fbu-screen-shield-active");
    setReason(nextReason);
  }, []);

  const resumeContent = useCallback(() => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "hidden"
    ) {
      return;
    }
    document.body.classList.remove("fbu-screen-shield-active");
    setReason(null);
  }, []);

  useEffect(() => {
    const isMac =
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(
        (navigator as Navigator & { userAgentData?: { platform?: string } })
          .userAgentData?.platform ||
          navigator.platform ||
          navigator.userAgent ||
          ""
      );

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

    const handleContentBlocked = (event: Event) => {
      const kind =
        event instanceof CustomEvent &&
        event.detail &&
        typeof event.detail.kind === "string"
          ? event.detail.kind
          : "";
      if (kind === "SCREENSHOT_SAVE") {
        activateShield("screenshot_shortcut");
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key || "";
      const code = event.code || "";

      if (key === "PrintScreen" || code === "PrintScreen") {
        event.preventDefault();
        try {
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText("").catch(() => {});
          }
        } catch {
          // Bỏ qua nếu trình duyệt không cấp quyền ghi clipboard
        }
        activateShield("printscreen");
        return;
      }

      const isMetaKey =
        key === "Meta" ||
        key === "OS" ||
        code === "MetaLeft" ||
        code === "MetaRight";

      // Trên Windows/Linux, phím Win (Meta) không bao giờ dùng để gõ văn bản;
      // che ngay khi vừa chạm phím Win để kịp phủ kín trước khi Win+Shift+S / Win+G / Win+Alt+R chụp khung hình.
      if (!isMac && (isMetaKey || (event.metaKey && !event.altKey))) {
        activateShield("os_shortcut");
        return;
      }

      // Trên Mac, che ngay khi giữ Cmd+Shift (trước khi nhấn 3/4/5/S).
      if (isMac && event.metaKey && event.shiftKey && !event.altKey) {
        activateShield("os_shortcut");
        return;
      }

      // Dự phòng nếu DevToolsGuard không dừng sự kiện Ctrl+Shift+S trước.
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        !event.altKey &&
        (code === "KeyS" || key.toUpperCase() === "S")
      ) {
        event.preventDefault();
        activateShield("screenshot_shortcut");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("fbu:content-blocked", handleContentBlocked);
    window.addEventListener("keydown", handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("fbu:content-blocked", handleContentBlocked);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      document.body.classList.remove("fbu-screen-shield-active");
    };
  }, [activateShield]);

  const copy = MODE_COPY[mode];
  const label = watermarkText.trim() || "Learn on FBU";

  const reasonMessage =
    reason === "printscreen"
      ? "Phát hiện phím chụp màn hình (PrintScreen). Nội dung đề đã được tạm che để bảo vệ dữ liệu."
      : reason === "os_shortcut"
      ? "Phát hiện phím hệ thống (Windows/Cmd+Shift) có thể kích hoạt công cụ chụp/quay màn hình. Nội dung đề đã được tạm che ngay lập tức."
      : reason === "screenshot_shortcut"
      ? "Phát hiện tổ hợp phím chụp/lưu trang (Ctrl+Shift+S). Nội dung đề đã được tạm che."
      : reason === "bfcache"
      ? "Bạn vừa quay lại trang từ lịch sử ứng dụng. Vui lòng xác nhận để hiển thị lại nội dung."
      : copy.defaultSubtitle;

  return (
    <>
      <div
        aria-hidden="true"
        data-screen-watermark="true"
        data-testid="screen-watermark"
        className="fbu-screen-watermark pointer-events-none fixed inset-0 z-[45] grid grid-cols-2 content-between gap-x-4 gap-y-8 overflow-hidden p-4 select-none sm:grid-cols-3 lg:grid-cols-4"
      >
        {WATERMARK_TILES.map((idx) => (
          <span
            key={idx}
            className="flex items-center justify-center whitespace-nowrap -rotate-24 text-center text-[12px] font-extrabold tracking-wider sm:text-[13px]"
          >
            {label}
          </span>
        ))}
      </div>

      {/* Luôn gắn sẵn trong DOM, ẩn/hiện thuần bằng CSS class body.fbu-screen-shield-active để đạt tốc độ phản hồi <1 khung hình */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={copy.title}
        data-screen-shield-overlay="true"
        data-testid="screen-privacy-shield"
        className="fixed inset-0 z-[200] items-center justify-center bg-slate-950 p-5 text-white"
      >
        <div className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
            <ShieldAlert className="h-6 w-6" />
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-white">{copy.title}</h2>
            <p className="text-sm leading-relaxed text-slate-200">
              {reasonMessage}
            </p>
            <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
              Giới hạn trình duyệt: web không thể chặn hoàn toàn công cụ chụp
              hoặc quay màn hình ở cấp hệ điều hành (Windows, Mac, điện thoại),
              nên hệ thống che kín ngay khi nhấn phím hệ thống/rời trang và gắn
              mã tài khoản ({label}) xuyên suốt đề thi để chống phát tán.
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
    </>
  );
}
