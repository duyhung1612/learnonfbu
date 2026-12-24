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
  const query = [
    `amount=${encodeURIComponent(String(Math.round(params.amountVnd)))}`,
    `addInfo=${encodeURIComponent(memo)}`,
    `accountName=${encodeURIComponent(accountName)}`,
  ].join("&");

  return `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(
    accountNumber
  )}-compact2.png?${query}`;
}

export function normalizeOrderCodeToken(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Chuẩn hóa mã tham chiếu giao dịch ngân hàng (vd: FT26348202838395).
 * Trả về null nếu rỗng hoặc quá ngắn (không đủ tin cậy để chống trùng).
 */
export function normalizeBankReferenceCode(
  value: string | null | undefined
): string | null {
  const clean = (value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length < 6) {
    return null;
  }
  return clean;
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

export const ORDER_STATUS_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 ngày

const globalForOrderTokenSecret = globalThis as typeof globalThis & {
  __fbuDevOrderTokenSecret?: string;
};

function getOrderStatusTokenSecret(): string {
  const secret =
    process.env.ORDER_STATUS_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.SEPAY_WEBHOOK_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Thiếu biến môi trường bí mật (ORDER_STATUS_SECRET hoặc AUTH_SECRET) để ký mã xác thực đơn hàng."
    );
  }
  if (!globalForOrderTokenSecret.__fbuDevOrderTokenSecret) {
    globalForOrderTokenSecret.__fbuDevOrderTokenSecret = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalForOrderTokenSecret.__fbuDevOrderTokenSecret;
}

export function createOrderStatusToken(
  orderCode: string,
  ttlSeconds = ORDER_STATUS_TOKEN_TTL_SECONDS,
  nowUnixSeconds = Math.floor(Date.now() / 1000)
): string {
  const secret = getOrderStatusTokenSecret();
  const normalizedCode = orderCode.trim().toUpperCase();
  const exp = nowUnixSeconds + Math.max(60, Math.floor(ttlSeconds));
  const sigHex = crypto
    .createHmac("sha256", secret)
    .update(`order_status:${normalizedCode}:${exp}`)
    .digest("hex")
    .slice(0, 40);
  return `${exp}.${sigHex}`;
}

export function verifyOrderStatusToken(
  orderCode: string,
  token: string,
  nowUnixSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!orderCode || !token) return false;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return false;
  const [expStr, sigHex] = parts;
  if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{32,64}$/i.test(sigHex)) {
    return false;
  }
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || nowUnixSeconds > exp) {
    return false;
  }

  let secret: string;
  try {
    secret = getOrderStatusTokenSecret();
  } catch {
    return false;
  }

  const normalizedCode = orderCode.trim().toUpperCase();
  const expectedSigHex = crypto
    .createHmac("sha256", secret)
    .update(`order_status:${normalizedCode}:${exp}`)
    .digest("hex")
    .slice(0, 40);

  const a = Buffer.from(sigHex.toLowerCase(), "utf8");
  const b = Buffer.from(expectedSigHex, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Xác thực webhook SePay HMAC-SHA256 hoặc Apikey theo chế độ cấu hình (`SEPAY_WEBHOOK_AUTH_MODE`):
 * - `hmac_timestamp`: bắt buộc `X-SePay-Signature` + `X-SePay-Timestamp` (Unix seconds, lệch <= 300s)
 * - `apikey`: bắt buộc `Authorization: Apikey <secret>` (hoặc Bearer/X-API-Key khi bật rõ)
 * - Mặc định (chưa đặt biến): chỉ chấp nhận `hmac_timestamp` hoặc `Authorization: Apikey <secret>` (tắt HMAC không timestamp).
 */
export function verifySePayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  authorizationHeader?: string | null;
  apiKeyHeader?: string | null;
  maxSkewSeconds?: number;
  nowUnixSeconds?: number;
}): { ok: boolean; error?: string; mode?: string } {
  const secret = (process.env.SEPAY_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return {
      ok: false,
      mode: "unconfigured",
      error: "Chưa cấu hình SEPAY_WEBHOOK_SECRET trên máy chủ.",
    };
  }

  const configuredMode = (process.env.SEPAY_WEBHOOK_AUTH_MODE || "")
    .trim()
    .toLowerCase();
  const allowHmacTimestamp =
    !configuredMode || configuredMode === "hmac_timestamp";
  const allowHmacRaw = configuredMode === "hmac_raw";
  const allowApikey = !configuredMode || configuredMode === "apikey";

  const sigRaw = (params.signatureHeader || "").trim();
  const tsRaw = (params.timestampHeader || "").trim();

  // 1) Kiểm tra HMAC-SHA256 kèm Timestamp (chuẩn chính thức mới của SePay)
  if (allowHmacTimestamp && sigRaw && tsRaw) {
    const rawTsNum = Number(tsRaw);
    const tsSec =
      Number.isFinite(rawTsNum) && tsRaw.replace(/\D/g, "").length >= 13
        ? Math.floor(rawTsNum / 1000)
        : rawTsNum;
    const nowSec = params.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
    const maxSkew = params.maxSkewSeconds ?? 300;
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > maxSkew) {
      return {
        ok: false,
        mode: "hmac_timestamp",
        error: "Dấu thời gian webhook SePay đã hết hạn hoặc không hợp lệ.",
      };
    }

    const candidate = sigRaw.toLowerCase().startsWith("sha256=")
      ? sigRaw.slice(7).trim()
      : sigRaw;
    const payloadToSign = `${tsRaw}.${params.rawBody}`;

    if (/^[a-f0-9]{64}$/i.test(candidate)) {
      const expectedHex = crypto
        .createHmac("sha256", secret)
        .update(payloadToSign)
        .digest("hex")
        .toLowerCase();

      const sigBuf = Buffer.from(candidate.toLowerCase(), "hex");
      const expectedBuf = Buffer.from(expectedHex, "hex");
      if (
        sigBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(sigBuf, expectedBuf)
      ) {
        return {
          ok: false,
          mode: "hmac_timestamp_hex",
          error: "Chữ ký HMAC SePay không khớp.",
        };
      }
      return { ok: true, mode: "hmac_timestamp_hex" };
    }

    const expectedB64 = crypto
      .createHmac("sha256", secret)
      .update(payloadToSign)
      .digest("base64");
    const a = crypto.createHash("sha256").update(candidate).digest();
    const b = crypto.createHash("sha256").update(expectedB64).digest();
    if (crypto.timingSafeEqual(a, b)) {
      return { ok: true, mode: "hmac_timestamp_b64" };
    }
    return {
      ok: false,
      mode: "hmac_timestamp_other",
      error: "Chữ ký HMAC SePay không khớp.",
    };
  }

  // 2) Chế độ HMAC-SHA256 không timestamp: chỉ bật nếu cấu hình tường minh SEPAY_WEBHOOK_AUTH_MODE=hmac_raw
  if (allowHmacRaw && sigRaw) {
    const candidate = sigRaw.toLowerCase().startsWith("sha256=")
      ? sigRaw.slice(7).trim()
      : sigRaw;
    if (/^[a-f0-9]{64}$/i.test(candidate)) {
      const expectedHex = crypto
        .createHmac("sha256", secret)
        .update(params.rawBody)
        .digest("hex");
      const a = Buffer.from(candidate.toLowerCase(), "hex");
      const b = Buffer.from(expectedHex.toLowerCase(), "hex");
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { ok: true, mode: "hmac_raw_hex" };
      }
      return {
        ok: false,
        mode: "hmac_raw_hex",
        error: "Chữ ký HMAC SePay không khớp.",
      };
    }
    const expectedB64 = crypto
      .createHmac("sha256", secret)
      .update(params.rawBody)
      .digest("base64");
    const a = crypto.createHash("sha256").update(candidate).digest();
    const b = crypto.createHash("sha256").update(expectedB64).digest();
    if (crypto.timingSafeEqual(a, b)) {
      return { ok: true, mode: "hmac_raw_b64" };
    }
    return {
      ok: false,
      mode: "hmac_raw_b64",
      error: "Chữ ký HMAC SePay không khớp.",
    };
  }

  // 3) Chế độ API Key (mặc định chỉ chấp nhận `Authorization: Apikey <secret>`; Bearer / X-API-Key chỉ mở khi bật SEPAY_WEBHOOK_AUTH_MODE=apikey)
  if (allowApikey) {
    const auth = (params.authorizationHeader || "").trim();
    const authLower = auth.toLowerCase();
    let providedToken = "";
    let authMode = "none";
    if (authLower.startsWith("apikey ")) {
      providedToken = auth.slice(7).trim();
      authMode = "auth_apikey";
    } else if (configuredMode === "apikey" && authLower.startsWith("bearer ")) {
      providedToken = auth.slice(7).trim();
      authMode = "auth_bearer";
    } else if (configuredMode === "apikey" && (params.apiKeyHeader || "").trim()) {
      providedToken = (params.apiKeyHeader || "").trim();
      authMode = "x_api_key";
    }

    if (providedToken) {
      const a = crypto.createHash("sha256").update(providedToken).digest();
      const b = crypto.createHash("sha256").update(secret).digest();
      if (crypto.timingSafeEqual(a, b)) {
        return { ok: true, mode: authMode };
      }
      return { ok: false, mode: authMode, error: "API Key SePay không hợp lệ." };
    }
  }

  return {
    ok: false,
    mode: "missing_or_disallowed_headers",
    error: "Header xác thực webhook SePay không hợp lệ hoặc không khớp chế độ bảo mật đang bật.",
  };
}
