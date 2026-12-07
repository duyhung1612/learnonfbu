"use client";

import { useEffect, useRef } from "react";
import { useToast } from "./ToastProvider";

const WARN_COOLDOWN_MS = 2600;
const INSPECT_COMBO_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyK", "KeyM"]);
const INSPECT_COMBO_KEYS = new Set(["I", "J", "C", "K", "M"]);
const MAC_INSPECT_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyU", "KeyK"]);
const MAC_INSPECT_KEYS = new Set(["I", "J", "C", "U", "K"]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const input = target as HTMLInputElement;
    return input.type !== "hidden";
  }
  return Boolean(target.closest("[contenteditable='true']"));
}

function classifyBlockedShortcut(
  event: KeyboardEvent
): "INSPECT" | "SAVE" | null {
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
    if (code === "KeyS" || key === "S") return "SAVE";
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
      event.preventDefault();
      event.stopPropagation();

      if (blockedKind === "INSPECT") {
        window.dispatchEvent(new CustomEvent("fbu:devtools-attempt"));
        notifyRestricted(
          "Thao tác F12 / kiểm tra mã nguồn bị hạn chế để bảo vệ dữ liệu bài thi."
        );
      } else {
        notifyRestricted(
          "Tính năng lưu trang đã bị tắt để bảo vệ nội dung hệ thống."
        );
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (isEditableTarget(event.target)) return;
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

    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("contextmenu", handleContextMenu, {
        capture: true,
      });
      window.removeEventListener("dragstart", handleDragStart, {
        capture: true,
      });
    };
  }, [showToast]);

  return null;
}
