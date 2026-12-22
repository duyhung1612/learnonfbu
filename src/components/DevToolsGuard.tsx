"use client";

import { useEffect, useRef } from "react";
import { useToast } from "./ToastProvider";
import {
  PROTECTED_SHORTCUT_LABELS,
  classifyProtectedContentShortcut,
  isEditableContentTarget,
} from "@/lib/content-protection";

const WARN_COOLDOWN_MS = 2600;
const DOCKED_DEVTOOLS_THRESHOLD_PX = 260;
const DOCKED_WARN_COOLDOWN_MS = 15_000;

function isActiveExamPath(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (document.body.classList.contains("fbu-exam-active")) {
    return true;
  }
  const path = window.location.pathname || "";
  return (
    path.startsWith("/student/attempts/") && !path.endsWith("/result")
  );
}

function isProtectedPrintPath(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (
    document.body.classList.contains("fbu-exam-active") ||
    document.body.classList.contains("fbu-content-protected")
  ) {
    return true;
  }
  const path = window.location.pathname || "";
  return (
    path.startsWith("/student/attempts/") ||
    path === "/student/review" ||
    path.startsWith("/student/review/")
  );
}
const INSPECT_COMBO_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyK", "KeyM"]);
const INSPECT_COMBO_KEYS = new Set(["I", "J", "C", "K", "M"]);
const MAC_INSPECT_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyU", "KeyK"]);
const MAC_INSPECT_KEYS = new Set(["I", "J", "C", "U", "K"]);

function classifyBlockedShortcut(
  event: KeyboardEvent
): "INSPECT" | "SCREENSHOT_SAVE" | "SAVE" | "PRINT" | null {
  const code = event.code || "";
  const key = (event.key || "").toUpperCase();

  if (code === "F12" || key === "F12") {
    return "INSPECT";
  }

  const hasCtrlOrMeta = event.ctrlKey || event.metaKey;
  if (
    hasCtrlOrMeta &&
    event.shiftKey &&
    (INSPECT_COMBO_CODES.has(code) || INSPECT_COMBO_KEYS.has(key))
  ) {
    return "INSPECT";
  }

  if (
    event.ctrlKey &&
    event.shiftKey &&
    (code === "KeyE" || key === "E")
  ) {
    return "INSPECT";
  }

  if (
    event.metaKey &&
    event.altKey &&
    (MAC_INSPECT_CODES.has(code) || MAC_INSPECT_KEYS.has(key))
  ) {
    return "INSPECT";
  }

  if (hasCtrlOrMeta && !event.shiftKey && !event.altKey) {
    if (code === "KeyU" || key === "U") return "INSPECT";
  }

  const contentKind = classifyProtectedContentShortcut(event);
  if (
    contentKind === "SCREENSHOT_SAVE" ||
    contentKind === "SAVE" ||
    contentKind === "PRINT"
  ) {
    return contentKind;
  }

  return null;
}

function silenceProductionDebugConsole(): void {
  if (process.env.NODE_ENV !== "production") return;
  try {
    const noop = () => {};
    const methods: Array<keyof Console> = [
      "log",
      "info",
      "debug",
      "table",
      "dir",
      "trace",
      "group",
      "groupCollapsed",
      "groupEnd",
    ];
    for (const m of methods) {
      try {
        Object.defineProperty(window.console, m, {
          value: noop,
          writable: false,
          configurable: false,
        });
      } catch {
        // Bỏ qua nếu môi trường trình duyệt khóa sửa thuộc tính console
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Chặn phím tắt kiểm tra mã nguồn (F12 / DevTools / View Source), chuột phải ngoài vùng nhập liệu,
 * khóa kéo ảnh, vô hiệu hóa console debug ở production và thông báo vi phạm khi đang làm bài thi.
 */
export function DevToolsGuard() {
  const { showToast } = useToast();
  const lastWarnAtRef = useRef(0);
  const lastDockedWarnAtRef = useRef(0);
  const dockedWasOpenRef = useRef(false);
  const consoleWarnedRef = useRef(false);

  useEffect(() => {
    if (!consoleWarnedRef.current) {
      consoleWarnedRef.current = true;
      console.warn(
        "%cDỪNG LẠI! — Bảo mật Learn on FBU",
        "color:#dc2626;font-size:20px;font-weight:800;"
      );
      console.warn(
        "Khu vực Console chỉ dành cho quản trị kỹ thuật. Tuyệt đối KHÔNG dán mã lạ tại đây (tránh tấn công Self-XSS chiếm phiên đăng nhập). Mọi hành vi khai thác trái phép đều bị ghi nhận nhật ký IP và khóa tài khoản."
      );
      silenceProductionDebugConsole();
    }

    const notifyRestricted = (message: string) => {
      const now = Date.now();
      if (now - lastWarnAtRef.current < WARN_COOLDOWN_MS) return;
      lastWarnAtRef.current = now;
      showToast(message, "warn", "Bảo vệ hệ thống");
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const blockedKind = classifyBlockedShortcut(event);
      if (!blockedKind) return;

      if (blockedKind === "PRINT") {
        const activeExam = isActiveExamPath();
        if (!activeExam && !isProtectedPrintPath()) return;
        event.preventDefault();
        event.stopPropagation();
        if (activeExam) {
          window.dispatchEvent(
            new CustomEvent("fbu:devtools-attempt", {
              detail: { reason: "Cố in / xuất PDF đề thi" },
            })
          );
          notifyRestricted(
            "Tính năng in hoặc xuất PDF bị khóa trong lúc đang làm bài thi."
          );
        } else {
          notifyRestricted(
            "Tính năng in hoặc xuất PDF bị khóa trên trang xem lại đề và ôn tập."
          );
        }
        return;
      }

      if (blockedKind === "SCREENSHOT_SAVE") {
        const activeExam = isActiveExamPath();
        if (!activeExam && !isProtectedPrintPath()) return;
        event.preventDefault();
        event.stopPropagation();
        if (document.querySelector('[data-screen-shield-overlay="true"]')) {
          document.body.classList.add("fbu-screen-shield-active");
        }
        window.dispatchEvent(
          new CustomEvent("fbu:content-blocked", {
            detail: {
              kind: "SCREENSHOT_SAVE",
              label: PROTECTED_SHORTCUT_LABELS.SCREENSHOT_SAVE,
            },
          })
        );
        if (activeExam) {
          notifyRestricted(
            "Tính năng chụp hoặc lưu trang đề thi (Ctrl+Shift+S) đã bị khóa để bảo vệ nội dung bài thi."
          );
        } else {
          notifyRestricted(
            "Tính năng chụp hoặc lưu trang (Ctrl+Shift+S) đã bị khóa trên trang xem lại đề và ôn tập."
          );
        }
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (blockedKind === "INSPECT") {
        window.dispatchEvent(
          new CustomEvent("fbu:devtools-attempt", {
            detail: { reason: "Cố mở công cụ kiểm tra (F12 / xem mã nguồn)" },
          })
        );
        notifyRestricted(
          "Thao tác F12 / kiểm tra mã nguồn bị hạn chế để bảo vệ dữ liệu bài thi."
        );
      } else {
        if (isActiveExamPath()) {
          window.dispatchEvent(
            new CustomEvent("fbu:content-blocked", {
              detail: { label: PROTECTED_SHORTCUT_LABELS.SAVE },
            })
          );
        }
        notifyRestricted(
          "Tính năng lưu trang đã bị tắt để bảo vệ nội dung hệ thống."
        );
      }
    };

    const handleBeforePrint = () => {
      if (isActiveExamPath()) {
        notifyRestricted(
          "Nội dung đề thi bị ẩn khi in / xuất PDF để bảo mật kỳ thi."
        );
        return;
      }
      if (isProtectedPrintPath()) {
        notifyRestricted(
          "Nội dung câu hỏi và đáp án bị ẩn khi in / xuất PDF để bảo vệ đề."
        );
      }
    };

    const checkDockedDevTools = () => {
      if (!isActiveExamPath()) {
        dockedWasOpenRef.current = false;
        return;
      }
      if (!window.matchMedia("(pointer: fine)").matches) {
        return;
      }
      const widthDelta = window.outerWidth - window.innerWidth;
      const heightDelta = window.outerHeight - window.innerHeight;
      const suspectedOpen =
        widthDelta > DOCKED_DEVTOOLS_THRESHOLD_PX ||
        heightDelta > DOCKED_DEVTOOLS_THRESHOLD_PX;

      if (!suspectedOpen) {
        dockedWasOpenRef.current = false;
        return;
      }

      const now = Date.now();
      if (
        !dockedWasOpenRef.current ||
        now - lastDockedWarnAtRef.current >= DOCKED_WARN_COOLDOWN_MS
      ) {
        dockedWasOpenRef.current = true;
        lastDockedWarnAtRef.current = now;
        window.dispatchEvent(new CustomEvent("fbu:devtools-detected"));
        notifyRestricted(
          "Phát hiện cửa sổ kiểm tra trình duyệt đang mở. Vui lòng đóng DevTools khi làm bài thi."
        );
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (isEditableContentTarget(event.target)) return;
      event.preventDefault();
      notifyRestricted(
        "Chuột phải đã được khóa trên khu vực này để bảo vệ nội dung hệ thống."
      );
    };

    const handleDragStart = (event: DragEvent) => {
      if (event.target instanceof HTMLImageElement) {
        event.preventDefault();
      }
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("contextmenu", handleContextMenu, { capture: true });
    window.addEventListener("dragstart", handleDragStart, { capture: true });
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("resize", checkDockedDevTools);
    const dockedTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        checkDockedDevTools();
      }
    }, 2500);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("contextmenu", handleContextMenu, {
        capture: true,
      });
      window.removeEventListener("dragstart", handleDragStart, {
        capture: true,
      });
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("resize", checkDockedDevTools);
      window.clearInterval(dockedTimer);
    };
  }, [showToast]);

  return null;
}
