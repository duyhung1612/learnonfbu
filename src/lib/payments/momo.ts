import crypto from "node:crypto";

export interface MomoConfig {
  partnerCode: string;
  accessKey: string;
  secretKey: string;
  endpointBase: string;
  isProduction: boolean;
}

export function getMomoConfig(): MomoConfig | null {
  const partnerCode = (process.env.MOMO_PARTNER_CODE || "").trim();
  const accessKey = (process.env.MOMO_ACCESS_KEY || "").trim();
  const secretKey = (process.env.MOMO_SECRET_KEY || "").trim();

  if (!partnerCode || !accessKey || !secretKey) {
    return null;
  }

  const isProduction =
    (process.env.MOMO_ENV || "").trim().toLowerCase() === "production";
  const endpointBase = isProduction
    ? "https://payment.momo.vn"
    : "https://test-payment.momo.vn";

  return {
    partnerCode,
    accessKey,
    secretKey,
    endpointBase,
    isProduction,
  };
}

export function signMomoCreateRequest(params: {
  accessKey: string;
  amount: number;
  extraData: string;
  ipnUrl: string;
  orderId: string;
  orderInfo: string;
  partnerCode: string;
  redirectUrl: string;
  requestId: string;
  requestType: string;
  secretKey: string;
}): string {
  const rawSignature = [
    `accessKey=${params.accessKey}`,
    `amount=${params.amount}`,
    `extraData=${params.extraData}`,
    `ipnUrl=${params.ipnUrl}`,
    `orderId=${params.orderId}`,
    `orderInfo=${params.orderInfo}`,
    `partnerCode=${params.partnerCode}`,
    `redirectUrl=${params.redirectUrl}`,
    `requestId=${params.requestId}`,
    `requestType=${params.requestType}`,
  ].join("&");

  return crypto
    .createHmac("sha256", params.secretKey)
    .update(rawSignature)
    .digest("hex");
}

export interface MomoIpnPayload {
  partnerCode?: string;
  orderId?: string;
  requestId?: string;
  amount?: number | string;
  orderInfo?: string;
  orderType?: string;
  transId?: number | string;
  resultCode?: number | string;
  message?: string;
  payType?: string;
  responseTime?: number | string;
  extraData?: string;
  signature?: string;
}

export function verifyMomoIpnSignature(
  payload: MomoIpnPayload,
  cfg?: MomoConfig | null,
  nowMs = Date.now()
): { ok: boolean; error?: string } {
  const config = cfg ?? getMomoConfig();
  if (!config) {
    return {
      ok: false,
      error: "Chưa cấu hình MOMO_PARTNER_CODE / MOMO_ACCESS_KEY / MOMO_SECRET_KEY.",
    };
  }

  const signature = String(payload.signature || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(signature)) {
    return { ok: false, error: "Chữ ký IPN MoMo không hợp lệ." };
  }

  if (payload.partnerCode && payload.partnerCode !== config.partnerCode) {
    return { ok: false, error: "PartnerCode MoMo không khớp." };
  }

  const rawSignature = [
    `accessKey=${config.accessKey}`,
    `amount=${payload.amount ?? ""}`,
    `extraData=${payload.extraData ?? ""}`,
    `message=${payload.message ?? ""}`,
    `orderId=${payload.orderId ?? ""}`,
    `orderInfo=${payload.orderInfo ?? ""}`,
    `orderType=${payload.orderType ?? ""}`,
    `partnerCode=${payload.partnerCode ?? config.partnerCode}`,
    `payType=${payload.payType ?? ""}`,
    `requestId=${payload.requestId ?? ""}`,
    `responseTime=${payload.responseTime ?? ""}`,
    `resultCode=${payload.resultCode ?? ""}`,
    `transId=${payload.transId ?? ""}`,
  ].join("&");

  const expectedHex = crypto
    .createHmac("sha256", config.secretKey)
    .update(rawSignature)
    .digest("hex")
    .toLowerCase();

  const a = Buffer.from(signature, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Chữ ký HMAC-SHA256 IPN MoMo không khớp." };
  }

  const rawRt =
    payload.responseTime !== undefined && payload.responseTime !== null
      ? String(payload.responseTime).trim()
      : "";
  if (rawRt) {
    const numRt = Number(rawRt);
    if (!Number.isFinite(numRt) || numRt <= 0) {
      return { ok: false, error: "Dấu thời gian responseTime MoMo không hợp lệ." };
    }
    const rtMs = rawRt.replace(/\D/g, "").length <= 10 ? numRt * 1000 : numRt;
    const maxSkewMs = 15 * 60 * 1000;
    if (Math.abs(nowMs - rtMs) > maxSkewMs) {
      return { ok: false, error: "Thông báo IPN MoMo đã quá hạn thời gian cho phép." };
    }
  }

  return { ok: true };
}

export async function createMomoWalletPayment(params: {
  orderCode: string;
  amountVnd: number;
  orderInfo: string;
  redirectUrl: string;
  ipnUrl: string;
  extraData?: string;
}): Promise<{
  ok: boolean;
  payUrl?: string;
  qrCodeUrl?: string;
  deeplink?: string;
  requestId?: string;
  isProduction?: boolean;
  error?: string;
}> {
  const config = getMomoConfig();
  if (!config) {
    return {
      ok: false,
      error:
        "Chưa cấu hình biến môi trường MoMo Business (MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY).",
    };
  }

  const amount = Math.round(params.amountVnd);
  if (!Number.isFinite(amount) || amount < 1000) {
    return {
      ok: false,
      error: "Số tiền thanh toán MoMo tối thiểu là 1.000đ.",
    };
  }

  const requestType = "captureWallet";
  const requestId = `${params.orderCode}-${Date.now()}`;
  const extraData = params.extraData || "";
  const cleanInfo = params.orderInfo.slice(0, 200);

  const signature = signMomoCreateRequest({
    accessKey: config.accessKey,
    amount,
    extraData,
    ipnUrl: params.ipnUrl,
    orderId: params.orderCode,
    orderInfo: cleanInfo,
    partnerCode: config.partnerCode,
    redirectUrl: params.redirectUrl,
    requestId,
    requestType,
    secretKey: config.secretKey,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(`${config.endpointBase}/v2/gateway/api/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        partnerCode: config.partnerCode,
        partnerName: "Learn on FBU",
        storeId: "LearnOnFBU",
        requestId,
        amount,
        orderId: params.orderCode,
        orderInfo: cleanInfo,
        redirectUrl: params.redirectUrl,
        ipnUrl: params.ipnUrl,
        lang: "vi",
        extraData,
        requestType,
        signature,
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      resultCode?: number;
      message?: string;
      payUrl?: string;
      qrCodeUrl?: string;
      deeplink?: string;
    } | null;

    if (!res.ok || !data || data.resultCode !== 0 || !data.payUrl) {
      return {
        ok: false,
        error:
          data?.message ||
          `MoMo từ chối tạo giao dịch (HTTP ${res.status}, resultCode=${data?.resultCode ?? "?"}).`,
      };
    }

    return {
      ok: true,
      payUrl: data.payUrl,
      qrCodeUrl: data.qrCodeUrl || undefined,
      deeplink: data.deeplink || undefined,
      requestId,
      isProduction: config.isProduction,
    };
  } catch (err) {
    console.error("Create MoMo wallet payment error:", err);
    return {
      ok: false,
      error: "Không thể kết nối cổng thanh toán MoMo.",
    };
  } finally {
    clearTimeout(timer);
  }
}
