"use client";

import { useEffect, useRef } from "react";
import { useToast } from "./ToastProvider";

const WARN_COOLDOWN_MS = 2600;
const INSPECT_COMBO_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyK"]);
const INSPECT_COMBO_KEYS = new Set(["I", "J", "C", "K"]);
const MAC_INSPECT_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyU"]);
const MAC_INSPECT_KEYS = new Set(["I", "J", "C", "U"]);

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

function isBlockedInspectShortcut(event: KeyboardEvent): boolean {
  const code = event.code || "";
  const key = (event.key || "").toUpperCase();

  if (code === "F12" || key === "F12") {
    return true;
  }

  const hasCtrlOrMeta = event.ctrlKey || event.metaKey;
  if (
    hasCtrlOrMeta &&
    event.shiftKey &&
    (INSPECT_COMBO_CODES.has(code) || INSPECT_COMBO_KEYS.has(key))
  ) {
    return true;
  }

  if (
    event.ctrlKey &&
    event.shiftKey &&
    (code === "KeyE" || key === "E")
  ) {
    return true;
  }

  if (
    event.metaKey &&
    event.altKey &&
    (MAC_INSPECT_CODES.has(code) || MAC_INSPECT_KEYS.has(key))
  ) {
    return true;
  }

  if (
    hasCtrlOrMeta &&
    !event.shiftKey &&
    !event.altKey &&
    (code === "KeyU" || key === "U" || code === "KeyS" || key === "S")
  ) {
    return true;
  }

  return false;
}

/**
 * Chặn phím tắt kiểm tra mã nguồn (F12 / DevTools / View Source), chuột phải ngoài vùng nhập liệu
 * và hiển thị cảnh báo bảo mật Console chống Self-XSS trên toàn hệ thống.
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
    }

    const notifyRestricted = (message: string) => {
      const now = Date.now();
      if (now - lastWarnAtRef.current < WARN_COOLDOWN_MS) return;
      lastWarnAtRef.current = now;
      showToast(message, "warn", "Bảo vệ hệ thống");
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isBlockedInspectShortcut(event)) return;
      event.preventDefault();
      event.stopPropagation();
      notifyRestricted(
        "Thao tác F12 / kiểm tra mã nguồn bị hạn chế để bảo vệ dữ liệu bài thi."
      );
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      notifyRestricted(
        "Chuột phải đã được khóa trên khu vực này để bảo vệ nội dung hệ thống."
      );
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("contextmenu", handleContextMenu, { capture: true });

    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("contextmenu", handleContextMenu, {
        capture: true,
      });
    };
  }, [showToast]);

  return null;
}
