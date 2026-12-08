/**
 * Trích xuất IP thật của client từ phần tử cuối cùng trong chuỗi x-forwarded-for
 * (IP được Vercel / reverse proxy tin cậy thêm vào cuối chuỗi để chống giả mạo header),
 * hoặc fallback sang IP kết nối trực tiếp (x-real-ip / request.ip nếu có).
 */
export function extractClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const directIp = (request as Request & { ip?: string | null }).ip?.trim();
  return directIp || null;
}

/**
 * Lấy toàn bộ chuỗi x-forwarded-for đã làm sạch ký tự điều khiển để lưu log đối soát.
 */
export function extractXffChain(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  const normalized = forwarded
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return null;
  return normalized.slice(0, 300);
}

/**
 * Trả về cả IP thực và toàn bộ chuỗi XFF phục vụ ghi AccessLog.
 */
export function extractClientIpInfo(request: Request): {
  ipAddress: string | null;
  xffChain: string | null;
} {
  return {
    ipAddress: extractClientIp(request),
    xffChain: extractXffChain(request),
  };
}
