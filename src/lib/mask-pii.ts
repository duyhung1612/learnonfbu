/**
 * Che bớt thông tin liên hệ (Email / SĐT / chuỗi tự do) khi trả qua API công khai.
 */
export function maskContact(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val || val === "Bổ sung sau thanh toán") return val;

  if (val.includes("@")) {
    const atIdx = val.indexOf("@");
    const local = val.slice(0, atIdx);
    const domain = val.slice(atIdx);
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***${domain}`;
  }

  const digits = val.replace(/\D/g, "");
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
  }

  if (val.length <= 4) {
    return `${val.slice(0, 1)}***`;
  }
  return `${val.slice(0, 2)}***${val.slice(-2)}`;
}

/**
 * Che bớt tên đăng nhập / MSSV trong các phản hồi công khai.
 */
export function maskUsername(raw: string | null | undefined): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (val.length <= 4) {
    return `${val.slice(0, 1)}***`;
  }
  return `${val.slice(0, 2)}***${val.slice(-2)}`;
}
