import { isSafeExternalHttpUrl } from "./url-safety";
import {
  DEFAULT_SUPPORT_DISPLAY_NAME,
  DEFAULT_SUPPORT_MESSENGER_URL,
  DEFAULT_SUPPORT_ZALO_PHONE,
} from "./app-settings-shared";
import { formatMaterialPriceVnd } from "./class-materials";

export interface SupportContactConfig {
  enabled: boolean;
  displayName: string;
  messengerUrl: string;
  zaloPhone: string;
  bankInfo: string;
}

export interface SupportClassOption {
  id: string;
  code: string;
  name: string;
  isOpen: boolean;
  materialPurchaseEnabled: boolean;
  materialPrice: number | null;
  materialPaymentNote: string | null;
}

/**
 * Chuẩn hóa liên kết Messenger: hỗ trợ URL Facebook profile (facebook.com/<username>)
 * lẫn m.me/<username> mà vẫn đảm bảo chỉ trả về URL https/http an toàn.
 */
export function resolveMessengerChatHref(rawUrl?: string | null): {
  chatHref: string;
  profileHref: string;
} {
  const candidate = (rawUrl || "").trim() || DEFAULT_SUPPORT_MESSENGER_URL;
  const safeProfile = isSafeExternalHttpUrl(candidate)
    ? candidate
    : DEFAULT_SUPPORT_MESSENGER_URL;

  try {
    const u = new URL(safeProfile);
    const host = u.hostname.toLowerCase();
    const cleanPath = u.pathname.replace(/^\/+|\/+$/g, "");
    if (
      (host === "facebook.com" ||
        host === "www.facebook.com" ||
        host === "m.facebook.com" ||
        host === "fb.com") &&
      cleanPath &&
      !cleanPath.includes("/") &&
      cleanPath !== "profile.php" &&
      cleanPath !== "messages"
    ) {
      return {
        chatHref: `https://m.me/${encodeURIComponent(cleanPath)}`,
        profileHref: safeProfile,
      };
    }
    if (host === "m.me") {
      return {
        chatHref: safeProfile,
        profileHref: safeProfile,
      };
    }
  } catch {
    // fallback below
  }

  return {
    chatHref: safeProfile,
    profileHref: safeProfile,
  };
}

export function normalizeZaloDigits(rawPhone?: string | null): string {
  const digits = (rawPhone || "").replace(/[^\d]/g, "");
  return digits.length >= 8 ? digits : DEFAULT_SUPPORT_ZALO_PHONE;
}

export function resolveZaloChatHref(rawPhone?: string | null): {
  digits: string;
  zaloHref: string;
} {
  const digits = normalizeZaloDigits(rawPhone);
  return {
    digits,
    zaloHref: `https://zalo.me/${digits}`,
  };
}

export function buildClassPurchaseChatTemplate(params: {
  classCode: string;
  className?: string | null;
  price?: number | null;
  orderCode?: string | null;
  buyerName?: string | null;
  studentCode?: string | null;
  paymentConfirmed?: boolean;
}): string {
  const priceLabel = formatMaterialPriceVnd(params.price);
  const parts = [
    `Chào ${DEFAULT_SUPPORT_DISPLAY_NAME}, em muốn đăng ký vào lớp & nhận tài liệu ${params.classCode}${
      params.className ? ` (${params.className})` : ""
    }.`,
    `- Giá gói lớp: ${priceLabel}`,
  ];
  if (params.orderCode) {
    parts.push(`- Mã đơn trên web: ${params.orderCode}`);
  }
  if (params.buyerName?.trim()) {
    parts.push(`- Họ tên: ${params.buyerName.trim()}`);
  }
  if (params.studentCode?.trim()) {
    parts.push(`- MSV: ${params.studentCode.trim().toUpperCase()}`);
  }
  if (params.paymentConfirmed) {
    parts.push("- Trạng thái: Em đã chuyển khoản, nhờ admin kiểm tra & duyệt giúp em ạ.");
  } else {
    parts.push("- Nhờ admin hướng dẫn chuyển khoản và duyệt vào lớp giúp em ạ.");
  }
  return parts.join("\n");
}

export function buildTransferMemoSuggestion(params: {
  orderCode?: string | null;
  studentCode?: string | null;
  classCode: string;
}): string {
  const tokens = [
    params.orderCode?.trim(),
    params.studentCode?.trim().toUpperCase(),
    params.classCode.trim().toUpperCase(),
  ].filter(Boolean);
  return tokens.join(" ");
}

export function isCskhVisibleOnPath(pathname: string): boolean {
  if (!pathname) return true;
  if (pathname === "/forbidden") return false;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return false;
  if (pathname === "/teacher" || pathname.startsWith("/teacher/")) return false;
  // Ẩn hoàn toàn trong phòng thi thực tế (/student/attempts/[attemptId]) để tránh bấm nhầm chuyển tab (AUTO_SUBMIT_3)
  if (/^\/student\/attempts\/[^/]+$/.test(pathname)) return false;
  return true;
}
