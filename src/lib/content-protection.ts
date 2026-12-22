export type ProtectedContentShortcutKind =
  | "SCREENSHOT_SAVE"
  | "SAVE"
  | "PRINT"
  | "COPY"
  | "CUT"
  | "SELECT_ALL";

export const PROTECTED_SHORTCUT_LABELS: Record<
  ProtectedContentShortcutKind,
  string
> = {
  SCREENSHOT_SAVE: "chụp / lưu trang (Ctrl+Shift+S)",
  SAVE: "lưu trang (Ctrl+S)",
  PRINT: "in / xuất PDF (Ctrl+P)",
  COPY: "sao chép",
  CUT: "cắt nội dung",
  SELECT_ALL: "chọn tất cả nội dung",
};

/**
 * Kiểm tra phần tử đích có phải ô nhập liệu / chỉnh sửa để không chặn thao tác gõ,
 * chọn chữ, copy/cắt hoặc chuột phải bên trong ô tự luận / góp ý / chọn đáp án.
 */
export function isEditableContentTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  if (target.closest("[contenteditable='true']")) return true;
  const formEl = target.closest("input, textarea, select");
  if (!formEl) return false;
  if (formEl.tagName === "INPUT") {
    return (formEl as HTMLInputElement).type !== "hidden";
  }
  return true;
}

/**
 * Phân loại các tổ hợp phím tắt chụp/lưu/in/sao chép/cắt/chọn tất cả trang đề.
 * Kiểm tra cả `event.code` và `event.key` để hoạt động ổn định với CapsLock/bộ gõ tiếng Việt,
 * đồng thời bỏ qua khi giữ Alt/AltGr để không cản trở việc gõ ký tự đặc biệt.
 */
export function classifyProtectedContentShortcut(
  event: Pick<
    KeyboardEvent,
    "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "code" | "key"
  >
): ProtectedContentShortcutKind | null {
  const hasCtrlOrMeta = event.ctrlKey || event.metaKey;
  if (!hasCtrlOrMeta || event.altKey) return null;

  const code = event.code || "";
  const key = (event.key || "").toUpperCase();

  if (code === "KeyS" || key === "S") {
    return event.shiftKey ? "SCREENSHOT_SAVE" : "SAVE";
  }

  if (code === "KeyP" || key === "P") {
    return "PRINT";
  }

  if (!event.shiftKey) {
    if (code === "KeyC" || key === "C") return "COPY";
    if (code === "KeyX" || key === "X") return "CUT";
    if (code === "KeyA" || key === "A") return "SELECT_ALL";
  }

  return null;
}

export function isPageWideProtectedShortcut(
  kind: ProtectedContentShortcutKind
): boolean {
  return kind === "SCREENSHOT_SAVE" || kind === "SAVE" || kind === "PRINT";
}
