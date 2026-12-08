import crypto from "node:crypto";

export interface VietQrConfig {
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export function getVietQrConfig(): VietQrConfig | null {
  const accountNumber = (
    process.env.SEPAY_ACCOUNT_NUMBER || ""
  )
    .trim()
    .replace(/\s+/g, "");
  if (!accountNumber) return null;

  const bankCode = (process.env.SEPAY_BANK_CODE || "MB").trim().toUpperCase();
  const accountName = (process.env.SEPAY_ACCOUNT_NAME || "LEARN ON FBU")
    .trim()
    .toUpperCase();

  return {
    bankCode,
    accountNumber,
    accountName,
  };
}

export function buildVietQrImageUrl(params: {
  amountVnd: number;
  orderCode: string;
  accountNumber?: string;
  bankCode?: string;
  accountName?: string;
}): string | null {
  const cfg = getVietQrConfig();
  const bankCode = (params.bankCode || cfg?.bankCode || "MB").trim();
  const accountNumber = (
    params.accountNumber || cfg?.accountNumber || ""
  ).trim();

  if (!accountNumber || !Number.isFinite(params.amountVnd) || params.amountVnd <= 0) {
    return null;
  }

  const accountName = (params.accountName || cfg?.accountName || "LEARN ON FBU").trim();
  const memo = params.orderCode.trim().toUpperCase();
  const search = new URLSearchParams({
    amount: String(Math.round(params.amountVnd)),
    addInfo: memo,
    accountName,
  });

  return `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(
    accountNumber
  )}-compact2.png?${search.toString()}`;
}

export function normalizeOrderCodeToken(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Tìm mã đơn hàng khớp trong nội dung chuyển khoản hoặc trường code của SePay.
 * Hỗ trợ dạng FBU-XXXXXX lẫn FBUXXXXXX (khi app ngân hàng bỏ dấu gạch ngang).
 */
export function extractCandidateOrderTokens(params: {
  code?: string | null;
  content?: string | null;
  description?: string | null;
}): string[] {
  const combined = [params.code || "", params.content || "", params.description || ""]
    .join(" ")
    .toUpperCase();

  const matches = combined.match(/FBU[-_\s]?[A-Z0-9]{4,16}/g) || [];
  const normalized = new Set<string>();
  for (const m of matches) {
    const clean = normalizeOrderCodeToken(m);
    if (clean.length >= 7) {
      normalized.add(clean);
      if (!clean.includes("-")) {
        normalized.add(`${clean.slice(0, 3)}-${clean.slice(3)}`);
      }
    }
  }
  if (params.code) {
    const cleanDirect = normalizeOrderCodeToken(params.code);
    if (cleanDirect.length >= 6) {
      normalized.add(cleanDirect);
      if (cleanDirect.startsWith("FBU") && cleanDirect.length > 3) {
        normalized.add(`FBU-${cleanDirect.slice(3)}`);
      }
    }
  }
  return Array.from(normalized);
}

export function createOrderStatusToken(orderCode: string): string {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    process.env.SEPAY_WEBHOOK_SECRET?.trim() ||
    "fallback-order-token-secret";
  return crypto
    .createHmac("sha256", secret)
    .update(`order_status:${orderCode.trim().toUpperCase()}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyOrderStatusToken(orderCode: string, token: string): boolean {
  if (!orderCode || !token) return false;
  const expected = createOrderStatusToken(orderCode);
  const a = Buffer.from(token.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Xác thực webhook SePay HMAC-SHA256:
 * - Header chuẩn: `X-SePay-Signature: sha256={hex}` + `X-SePay-Timestamp` (Unix seconds, <= 300s)
 * - Chuỗi ký: `${timestamp}.${rawBody}` bằng `SEPAY_WEBHOOK_SECRET`
 * - Bảo vệ timing attack bằng crypto.timingSafeEqual
 */
export function verifySePayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  authorizationHeader?: string | null;
  maxSkewSeconds?: number;
  nowUnixSeconds?: number;
}): { ok: boolean; error?: string } {
  const secret = (process.env.SEPAY_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return {
      ok: false,
      error: "Chưa cấu hình SEPAY_WEBHOOK_SECRET trên máy chủ.",
    };
  }

  const sigRaw = (params.signatureHeader || "").trim();
  const tsRaw = (params.timestampHeader || "").trim();

  // Kiểm tra HMAC-SHA256 chính thức của SePay
  if (sigRaw && tsRaw) {
    const tsNum = Number(tsRaw);
    const nowSec = params.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
    const maxSkew = params.maxSkewSeconds ?? 300;
    if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkew) {
      return {
        ok: false,
        error: "Dấu thời gian webhook SePay đã hết hạn hoặc không hợp lệ.",
      };
    }

    const hexPart = sigRaw.toLowerCase().startsWith("sha256=")
      ? sigRaw.slice(7).trim().toLowerCase()
      : sigRaw.toLowerCase();

    if (!/^[a-f0-9]{64}$/.test(hexPart)) {
      return { ok: false, error: "Định dạng chữ ký HMAC SePay không hợp lệ." };
    }

    const expectedHex = crypto
      .createHmac("sha256", secret)
      .update(`${tsRaw}.${params.rawBody}`)
      .digest("hex")
      .toLowerCase();

    const sigBuf = Buffer.from(hexPart, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return { ok: false, error: "Chữ ký HMAC SePay không khớp." };
    }
    return { ok: true };
  }

  // Chế độ API Key (nếu SePay gửi `Authorization: Apikey <secret>` khi không dùng HMAC header)
  const auth = (params.authorizationHeader || "").trim();
  if (auth.toLowerCase().startsWith("apikey ")) {
    const provided = auth.slice(7).trim();
    const a = crypto.createHash("sha256").update(provided).digest();
    const b = crypto.createHash("sha256").update(secret).digest();
    if (crypto.timingSafeEqual(a, b)) {
      return { ok: true };
    }
    return { ok: false, error: "API Key SePay không hợp lệ." };
  }

  return {
    ok: false,
    error: "Thiếu header xác thực X-SePay-Signature / X-SePay-Timestamp.",
  };
}
