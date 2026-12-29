import crypto from "node:crypto";
import {
  MaterialOrderStatus,
  MaterialOrderType,
  PaymentProvider,
  Prisma,
  PrismaClient,
  Role,
} from "@prisma/client";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { prisma } from "@/lib/db/prisma";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import { checkClassJoinError } from "@/lib/class-service";
import { formatBuyerContact } from "@/lib/class-materials";
import { findOrderByBankReferenceTx } from "@/lib/batch-access";
import {
  buildGoogleFormIdempotencyKey,
  GOOGLE_FORM_MSSV_RE,
  validateAllowedGoogleFormEmail,
  validateAllowedGoogleFormMajor,
  validateOptionalGoogleFormPhone,
  validateSafeStudentFullName,
} from "@/lib/google-form-register";
import {
  buildVietQrImageUrl,
  createOrderStatusToken,
  getVietQrConfig,
  normalizeBankReferenceCode,
} from "@/lib/payments/vietqr-sepay";
import { isSafeExternalHttpUrl } from "@/lib/url-safety";
import {
  checkGlobalEmailBurstPacing,
  hasPermanentBounce,
  normalizeOptionalEmail,
  sendToeicAccountIssuedEmail,
  sendToeicAlreadyEnrolledEmail,
  sendToeicExistingAccountEnrolledEmail,
  sendToeicPaymentInstructionsEmail,
} from "@/lib/email";
import { getGmailSafeLimits } from "@/lib/email-queue-policy";
import {
  TOEIC_DEFAULT_CLASS_CODE,
  TOEIC_ORDER_AMOUNT_VND,
  TOEIC_ORDER_PREFIX,
} from "@/lib/toeic-order-shared";

export {
  TOEIC_DEFAULT_CLASS_CODE,
  TOEIC_ORDER_AMOUNT_VND,
  TOEIC_ORDER_PREFIX,
};

type DbClient = PrismaClient | Prisma.TransactionClient;

const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@]/;
const SUSPICIOUS_LINK_OR_CODE_RE =
  /(https?:\/\/|www\.|javascript:|data:|vbscript:|<\/?\s*[a-z]|onerror\s*=|onload\s*=|onclick\s*=|alert\s*\(|eval\s*\(|document\.|window\.|select\s+.+\s+from|union\s+select|drop\s+table|\b(t\.me|zalo\.me|fb\.com|bit\.ly|tinyurl\.com)\b)/i;

export class ToeicOrderError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export function getAppSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : "") ||
    "https://learnonfbu.vercel.app";
  return raw.replace(/\/+$/, "");
}

export function buildToeicOrderLookupUrl(orderCode: string): {
  path: string;
  absoluteUrl: string;
  statusToken: string;
} {
  const statusToken = createOrderStatusToken(orderCode);
  const path = `/tra-cuu-don?orderCode=${encodeURIComponent(
    orderCode
  )}&token=${encodeURIComponent(statusToken)}`;
  return {
    path,
    absoluteUrl: `${getAppSiteBaseUrl()}${path}`,
    statusToken,
  };
}

export function getToeicClassCode(): string {
  return (
    process.env.TOEIC_CLASS_CODE?.trim().toUpperCase() ||
    TOEIC_DEFAULT_CLASS_CODE
  );
}

export async function resolveToeicClass(db: DbClient = prisma) {
  const code = getToeicClassCode();
  return db.class.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      name: true,
      isOpen: true,
      maxCapacity: true,
      teacherId: true,
    },
  });
}

export function generateToeicOrderCode(studentCode: string): string {
  const digits = studentCode.replace(/\D/g, "");
  const msvTail = digits.slice(-4).padStart(4, "0");
  const randHex = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `${TOEIC_ORDER_PREFIX}${msvTail}${randHex}`;
}

export function extractStudentCodeHintFromContent(
  ...parts: Array<string | null | undefined>
): string | null {
  const combined = parts.filter(Boolean).join(" ");
  if (!combined) return null;
  const matches = combined.match(/(?<!\d)(\d{8,12})(?!\d)/g) || [];
  return matches[0] ?? null;
}

export function sanitizeSePayRawPayload(payload: {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  subAccount?: string | null;
  code?: string | null;
  content?: string | null;
  transferType?: string;
  description?: string | null;
  transferAmount?: number | string;
  referenceCode?: string | null;
}): Prisma.InputJsonValue {
  return {
    id: payload.id !== undefined && payload.id !== null ? String(payload.id).slice(0, 64) : null,
    gateway: payload.gateway ? String(payload.gateway).slice(0, 60) : null,
    transactionDate: payload.transactionDate
      ? String(payload.transactionDate).slice(0, 60)
      : null,
    accountNumber: payload.accountNumber
      ? String(payload.accountNumber).slice(0, 40)
      : null,
    subAccount: payload.subAccount ? String(payload.subAccount).slice(0, 40) : null,
    code: payload.code ? String(payload.code).slice(0, 60) : null,
    content: payload.content ? String(payload.content).slice(0, 300) : null,
    transferType: payload.transferType
      ? String(payload.transferType).slice(0, 16)
      : null,
    description: payload.description
      ? String(payload.description).slice(0, 300)
      : null,
    transferAmount:
      payload.transferAmount !== undefined ? Number(payload.transferAmount) : null,
    referenceCode: payload.referenceCode
      ? String(payload.referenceCode).slice(0, 80)
      : null,
  };
}

export async function recordSePayPaymentInbox(params: {
  gatewayTxId: string;
  bankReferenceCode?: string | null;
  accountNumber?: string | null;
  transferAmount: number;
  orderCodeToken?: string | null;
  studentCodeHint?: string | null;
  transferContent?: string | null;
  transactionDate?: string | null;
  gateway?: string | null;
  rawPayload?: Prisma.InputJsonValue;
  status: string;
  matchedOrderId?: string | null;
  matchedOrderCode?: string | null;
  note?: string | null;
  reconciledAt?: Date | null;
}) {
  try {
    const cleanAmount = Number.isFinite(params.transferAmount)
      ? Math.round(params.transferAmount)
      : 0;
    const cleanContent = params.transferContent
      ? params.transferContent.slice(0, 300)
      : null;
    const cleanNote = params.note ? params.note.slice(0, 500) : null;

    await prisma.sePayPaymentInbox.upsert({
      where: { gatewayTxId: params.gatewayTxId },
      create: {
        gatewayTxId: params.gatewayTxId,
        bankReferenceCode: params.bankReferenceCode ?? null,
        accountNumber: params.accountNumber ? params.accountNumber.slice(0, 40) : null,
        transferAmount: cleanAmount,
        orderCodeToken: params.orderCodeToken
          ? params.orderCodeToken.slice(0, 32)
          : null,
        studentCodeHint: params.studentCodeHint
          ? params.studentCodeHint.slice(0, 20)
          : null,
        transferContent: cleanContent,
        transactionDate: params.transactionDate
          ? params.transactionDate.slice(0, 60)
          : null,
        gateway: params.gateway ? params.gateway.slice(0, 60) : null,
        rawPayload: params.rawPayload ?? Prisma.DbNull,
        status: params.status,
        matchedOrderId: params.matchedOrderId ?? null,
        matchedOrderCode: params.matchedOrderCode ?? null,
        note: cleanNote,
        reconciledAt: params.reconciledAt ?? null,
      },
      update: {
        status: params.status,
        matchedOrderId: params.matchedOrderId ?? undefined,
        matchedOrderCode: params.matchedOrderCode ?? undefined,
        note: cleanNote ?? undefined,
        reconciledAt: params.reconciledAt ?? undefined,
        ...(params.orderCodeToken ? { orderCodeToken: params.orderCodeToken.slice(0, 32) } : {}),
        ...(params.studentCodeHint ? { studentCodeHint: params.studentCodeHint.slice(0, 20) } : {}),
      },
    });
  } catch {
    // Không để lỗi ghi sổ đối soát phụ làm sập webhook SePay
  }
}

export interface ParsedToeicFormPayload {
  fullName: string;
  studentCode: string;
  email: string;
  phone: string | null;
  major: string;
  studentClassName: string | null;
  registrationConfirmed: boolean;
  billUrl: string | null;
  sheetRow: number | null;
  spreadsheetId: string | null;
  sheetName: string | null;
  submittedAt: string | null;
  idempotencyKey: string;
}

export function splitSafeBillUrls(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const items = raw
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const safe: string[] = [];
  for (const item of items) {
    if (item.length > 500) continue;
    try {
      const u = new URL(item);
      if (u.protocol !== "https:") continue;
      if (!isSafeExternalHttpUrl(item)) continue;
      if (!safe.includes(item)) safe.push(item);
    } catch {
      continue;
    }
    if (safe.length >= 5) break;
  }
  return safe;
}

export function mergeSafeBillUrls(
  existing: string | null | undefined,
  incoming: string | null | undefined
): string | null {
  const merged = Array.from(
    new Set([...splitSafeBillUrls(existing), ...splitSafeBillUrls(incoming)])
  ).slice(0, 5);
  return merged.length > 0 ? merged.join("\n") : null;
}

function parseOptionalBillUrls(raw: unknown): {
  ok: boolean;
  value: string | null;
  error?: string;
} {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  let parts: string[] = [];
  if (Array.isArray(raw)) {
    parts = raw
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, value: null };
    parts = trimmed
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    return {
      ok: false,
      value: null,
      error: "Link ảnh bill không đúng định dạng.",
    };
  }

  if (parts.length === 0) return { ok: true, value: null };
  const safe: string[] = [];
  for (const part of parts) {
    if (part.length > 500) {
      return {
        ok: false,
        value: null,
        error: "Link ảnh bill quá dài (tối đa 500 ký tự mỗi link).",
      };
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(part);
    } catch {
      return {
        ok: false,
        value: null,
        error: "Link ảnh bill không hợp lệ (chỉ chấp nhận URL https:// an toàn).",
      };
    }
    if (parsedUrl.protocol !== "https:" || !isSafeExternalHttpUrl(part)) {
      return {
        ok: false,
        value: null,
        error: "Link ảnh bill không an toàn (chỉ chấp nhận đường dẫn https:// công khai).",
      };
    }
    if (!safe.includes(part)) safe.push(part);
    if (safe.length >= 5) break;
  }
  return { ok: true, value: safe.join("\n") };
}

function normalizeConfirmText(raw: string): string {
  return raw
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function parseToeicRegistrationConfirm(raw: unknown): {
  ok: boolean;
  value: boolean;
  error?: string;
} {
  if (raw === undefined || raw === null) {
    return { ok: true, value: true };
  }
  if (typeof raw === "boolean") {
    return raw
      ? { ok: true, value: true }
      : {
          ok: false,
          value: false,
          error: "Bạn cần xác nhận đăng ký lớp TOEIC 30.000đ trước khi gửi Form.",
        };
  }
  if (typeof raw === "string") {
    const norm = normalizeConfirmText(raw);
    if (!norm || /^(khong|no|false|chua|0)$/.test(norm)) {
      return {
        ok: false,
        value: false,
        error: "Bạn cần xác nhận đăng ký lớp TOEIC 30.000đ trước khi gửi Form.",
      };
    }
    if (
      /^(true|yes|co|ok|1)$/.test(norm) ||
      /(xac nhan|dong y|cam ket|30\.?000|toeic)/.test(norm)
    ) {
      return { ok: true, value: true };
    }
    return {
      ok: false,
      value: false,
      error: "Nội dung xác nhận đăng ký TOEIC 30.000đ không hợp lệ.",
    };
  }
  return {
    ok: false,
    value: false,
    error: "Trường xác nhận đăng ký TOEIC 30.000đ không hợp lệ.",
  };
}

function pickOptionalBillValue(obj: Record<string, unknown>): unknown {
  const keys = [
    "billUrl",
    "billLink",
    "billUrls",
    "billImageUrl",
    "anhBill",
    "minhChung",
    "anhChuyenKhoan",
    "bill",
  ];
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (val === undefined || val === null) continue;
    if (typeof val === "string" && !val.trim()) continue;
    if (Array.isArray(val) && val.length === 0) continue;
    return val;
  }
  return undefined;
}

function pickOptionalConfirmValue(obj: Record<string, unknown>): unknown {
  const keys = [
    "registrationConfirmed",
    "confirmed",
    "confirmToeic",
    "xacNhan",
    "xacNhanDangKy",
    "dongY",
  ];
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    return obj[key];
  }
  return undefined;
}

export type ParseToeicFormResult =
  | { ok: true; data: ParsedToeicFormPayload }
  | { ok: false; errors: string[] };

function pickFirstString(
  obj: Record<string, unknown>,
  keys: string[]
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string") return val;
    if (typeof val === "number" || typeof val === "boolean") return String(val);
  }
  return "";
}

function pickOptionalPhoneValue(obj: Record<string, unknown>): unknown {
  const keys = ["phone", "sdtZalo", "sdt", "soDienThoai", "zaloPhone", "zalo"];
  let fallback: unknown = undefined;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (val === undefined || val === null) continue;
    if (typeof val === "string" && !val.trim()) {
      if (fallback === undefined) fallback = val;
      continue;
    }
    return val;
  }
  return fallback;
}

export function parseToeicFormPayload(raw: unknown): ParseToeicFormResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      errors: ["Dữ liệu gửi lên không đúng định dạng JSON đối tượng."],
    };
  }

  const obj = raw as Record<string, unknown>;
  const errors: string[] = [];

  const rawSheetRow = obj.sheetRow;
  const sheetRow =
    typeof rawSheetRow === "number" &&
    Number.isInteger(rawSheetRow) &&
    rawSheetRow > 0
      ? rawSheetRow
      : null;

  const spreadsheetIdRaw =
    typeof obj.spreadsheetId === "string" ? obj.spreadsheetId.trim() : "";
  const spreadsheetId = spreadsheetIdRaw ? spreadsheetIdRaw.slice(0, 80) : null;

  const sheetNameRaw =
    typeof obj.sheetName === "string" ? obj.sheetName.trim() : "";
  const sheetName = sheetNameRaw ? sheetNameRaw.slice(0, 80) : null;

  const submittedAtRaw =
    typeof obj.submittedAt === "string" ? obj.submittedAt.trim() : "";
  const submittedAt = submittedAtRaw ? submittedAtRaw.slice(0, 64) : null;

  const rawFullName = pickFirstString(obj, [
    "fullName",
    "hoTen",
    "full_name",
  ]).slice(0, 120);
  const nameCheck = validateSafeStudentFullName(rawFullName);
  if (!nameCheck.ok && nameCheck.error) {
    errors.push(nameCheck.error);
  }

  const rawMssv = pickFirstString(obj, [
    "mssv",
    "msv",
    "studentCode",
    "username",
    "maSinhVien",
  ])
    .trim()
    .replace(/\s+/g, "");
  if (!rawMssv) {
    errors.push("Thiếu MSV sinh viên.");
  } else if (
    FORMULA_INJECTION_PREFIX_RE.test(rawMssv) ||
    SUSPICIOUS_LINK_OR_CODE_RE.test(rawMssv) ||
    !GOOGLE_FORM_MSSV_RE.test(rawMssv)
  ) {
    errors.push(
      `MSV "${rawMssv.slice(0, 30)}" không đúng định dạng sinh viên FBU (phải gồm 8–12 chữ số).`
    );
  }

  const rawEmail = pickFirstString(obj, ["email", "gmail"]).trim();
  const emailCheck = validateAllowedGoogleFormEmail(rawEmail);
  if (!emailCheck.ok && emailCheck.error) {
    errors.push(emailCheck.error);
  }

  const rawPhoneVal = pickOptionalPhoneValue(obj);
  const phoneCheck = validateOptionalGoogleFormPhone(rawPhoneVal);
  if (!phoneCheck.ok && phoneCheck.error) {
    errors.push(phoneCheck.error);
  }

  const rawMajor = pickFirstString(obj, [
    "major",
    "nganhHoc",
    "nganh",
    "nganhLop",
  ])
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 120);

  const rawStudentClass = pickFirstString(obj, [
    "studentClass",
    "studentClassName",
    "lopHanhChinh",
    "lop",
    "className",
  ])
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 80);

  let resolvedMajor = "";
  let resolvedStudentClass: string | null = rawStudentClass || null;

  if (!rawMajor) {
    errors.push("Thiếu Ngành học / Lớp.");
  } else if (
    FORMULA_INJECTION_PREFIX_RE.test(rawMajor) ||
    SUSPICIOUS_LINK_OR_CODE_RE.test(rawMajor)
  ) {
    errors.push("Ngành học / Lớp chứa link hoặc ký tự không hợp lệ.");
  } else {
    const strictMajor = validateAllowedGoogleFormMajor(rawMajor);
    if (strictMajor.ok && strictMajor.value) {
      resolvedMajor = strictMajor.value;
    } else {
      // Hỗ trợ trường gộp "Ngành/Lớp" (ví dụ: "Công nghệ thông tin - D13.48.01")
      const splitParts = rawMajor.split(/\s*(?:\/|-|–|\||,)\s*/);
      const firstPartCheck = splitParts[0]
        ? validateAllowedGoogleFormMajor(splitParts[0])
        : { ok: false, value: null };
      if (firstPartCheck.ok && firstPartCheck.value) {
        resolvedMajor = firstPartCheck.value;
        if (!resolvedStudentClass) {
          resolvedStudentClass = rawMajor.slice(0, 80);
        }
      } else {
        errors.push(
          strictMajor.error ||
            `Ngành học "${rawMajor.slice(0, 60)}" không nằm trong danh sách cho phép của FBU.`
        );
      }
    }
  }

  if (
    resolvedStudentClass &&
    (FORMULA_INJECTION_PREFIX_RE.test(resolvedStudentClass) ||
      SUSPICIOUS_LINK_OR_CODE_RE.test(resolvedStudentClass))
  ) {
    errors.push("Lớp hành chính chứa link hoặc ký tự không hợp lệ.");
  }

  const confirmCheck = parseToeicRegistrationConfirm(
    pickOptionalConfirmValue(obj)
  );
  if (!confirmCheck.ok && confirmCheck.error) {
    errors.push(confirmCheck.error);
  }

  const billCheck = parseOptionalBillUrls(pickOptionalBillValue(obj));
  if (!billCheck.ok && billCheck.error) {
    errors.push(billCheck.error);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const baseKey = buildGoogleFormIdempotencyKey({
    spreadsheetId: spreadsheetId || "toeic-default",
    sheetName: sheetName || "toeic-sheet",
    sheetRow,
    submittedAt,
    username: rawMssv,
    email: emailCheck.value,
    phone: phoneCheck.value,
    rawClassesText: `TOEIC:${resolvedMajor}:${resolvedStudentClass || ""}`,
  });

  return {
    ok: true,
    data: {
      fullName: nameCheck.value,
      studentCode: rawMssv,
      email: emailCheck.value,
      phone: phoneCheck.value,
      major: resolvedMajor,
      studentClassName: resolvedStudentClass,
      registrationConfirmed: confirmCheck.value,
      billUrl: billCheck.value,
      sheetRow,
      spreadsheetId,
      sheetName,
      submittedAt,
      idempotencyKey: `toeic:${baseKey}`,
    },
  };
}

export function formatBankInfoSummary(): string | null {
  const cfg = getVietQrConfig();
  if (!cfg) return null;
  return `${cfg.bankCode} — STK ${cfg.accountNumber} (${cfg.accountName})`;
}

export interface FulfillToeicOrderResult {
  ok: boolean;
  alreadyFulfilled: boolean;
  orderId: string;
  orderCode: string;
  toeicStatus: string;
  accountAction: string;
  studentId: string | null;
  studentUsername: string | null;
  enrolledClassCode: string | null;
  emailStatus: string | null;
  emailDelivered: boolean;
  message: string;
}

/**
 * Xử lý hoàn tất đơn TOEIC 30.000đ (nguyên tử & idempotent):
 * - Chỉ gọi từ SePay webhook (sau khi đã xác thực chữ ký + đúng TK + đúng 30.000đ + đúng mã đơn)
 *   hoặc từ Admin duyệt tay 1 chạm dự phòng (`provider = PaymentProvider.MANUAL`).
 * - MSV chưa có tài khoản: tạo TK mới theo MSV, duyệt vào lớp TOEIC, gửi Gmail mật khẩu tạm (không log/lưu MK).
 * - MSV đã có tài khoản (khớp Gmail hoặc chưa có Gmail): giữ nguyên mật khẩu cũ, duyệt vào lớp TOEIC, gửi Gmail xác nhận.
 * - MSV đã ở sẵn trong lớp TOEIC: không tạo trùng, ghi nhận đơn hoàn tất, gửi Gmail thông báo đã có lớp.
 * - Mâu thuẫn Gmail / TK khóa / GV-Admin / lớp đóng-đầy: VẪN giữ bằng chứng đã thanh toán, gắn NEEDS_SUPPORT để Admin xử lý.
 */
export async function fulfillToeicOrderTransaction(params: {
  orderId: string;
  provider: PaymentProvider;
  gatewayTxId?: string | null;
  bankReferenceCode?: string | null;
  gatewayPayload?: Prisma.InputJsonValue;
  expectAmountVnd?: number | null;
  reviewerId?: string | null;
  manualNote?: string | null;
}): Promise<FulfillToeicOrderResult> {
  const now = new Date();
  const normalizedBankRef = normalizeBankReferenceCode(params.bankReferenceCode);
  const isManualBackup = params.provider === PaymentProvider.MANUAL;

  if (!isManualBackup) {
    if (
      params.expectAmountVnd === undefined ||
      params.expectAmountVnd === null ||
      !Number.isInteger(params.expectAmountVnd) ||
      params.expectAmountVnd !== TOEIC_ORDER_AMOUNT_VND
    ) {
      throw new ToeicOrderError(
        400,
        `Đơn lớp TOEIC chỉ tự duyệt khi SePay xác nhận đúng ${TOEIC_ORDER_AMOUNT_VND.toLocaleString(
          "vi-VN"
        )}đ.`
      );
    }
  }

  let txResult;
  try {
    txResult = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ClassMaterialOrder" WHERE id = ${params.orderId} FOR UPDATE`;
        const order = await tx.classMaterialOrder.findUnique({
          where: { id: params.orderId },
          include: {
            toeicOrder: true,
            class: {
              select: {
                id: true,
                code: true,
                name: true,
                isOpen: true,
                maxCapacity: true,
              },
            },
          },
        });

        if (!order || !order.toeicOrder) {
          throw new ToeicOrderError(404, "Không tìm thấy đơn lớp TOEIC.");
        }

        const toeic = order.toeicOrder;

        await tx.$queryRaw`SELECT id FROM "ToeicOrder" WHERE id = ${toeic.id} FOR UPDATE`;

        if (order.status === MaterialOrderStatus.CANCELLED) {
          throw new ToeicOrderError(
            409,
            `Đơn TOEIC ${order.orderCode} đã bị hủy trước đó.`
          );
        }

        // Chống dùng lại mã giao dịch SePay / mã tham chiếu ngân hàng cho đơn khác
        if (params.gatewayTxId) {
          const dupTx = await tx.classMaterialOrder.findFirst({
            where: {
              gatewayTxId: params.gatewayTxId,
              id: { not: order.id },
            },
            select: { orderCode: true },
          });
          if (dupTx) {
            throw new ToeicOrderError(
              409,
              `Mã giao dịch ${params.gatewayTxId} đã được dùng cho đơn ${dupTx.orderCode}.`
            );
          }
          if (order.gatewayTxId && order.gatewayTxId !== params.gatewayTxId) {
            throw new ToeicOrderError(
              409,
              `Đơn ${order.orderCode} đã gắn với mã giao dịch khác.`
            );
          }
        }

        if (normalizedBankRef) {
          const dupBankRef = await findOrderByBankReferenceTx(
            tx,
            normalizedBankRef,
            order.id
          );
          if (dupBankRef) {
            throw new ToeicOrderError(
              409,
              `Mã tham chiếu ngân hàng ${normalizedBankRef} đã được dùng cho đơn ${dupBankRef.orderCode}.`
            );
          }
        }

        // Idempotency: nếu đơn đã chốt hoàn tất & đã duyệt vào lớp thì bỏ qua an toàn
        if (
          order.status === MaterialOrderStatus.CONFIRMED &&
          order.approvalStatus === "APPROVED" &&
          order.fulfilledAt &&
          (toeic.toeicStatus === "ENROLLED_NEW_ACCOUNT" ||
            toeic.toeicStatus === "ENROLLED_EXISTING_ACCOUNT" ||
            toeic.toeicStatus === "ALREADY_ENROLLED_COMPLETED" ||
            toeic.toeicStatus === "EMAIL_FAILED")
        ) {
          const existingStudent = order.userId
            ? await tx.user.findUnique({
                where: { id: order.userId },
                select: { id: true, username: true, fullName: true, email: true },
              })
            : null;
          return {
            alreadyFulfilled: true,
            orderId: order.id,
            orderCode: order.orderCode,
            classLabel: `${order.class.code} — ${order.class.name}`,
            classCode: order.class.code,
            toeicStatus: toeic.toeicStatus,
            accountAction: toeic.accountAction || "NONE",
            student: existingStudent,
            toeicEmail: toeic.email,
            toeicFullName: toeic.fullName,
            issuedTempPassword: null as string | null,
            paidAmountVnd: toeic.paidAmountVnd ?? order.amountVnd,
            lastError: toeic.lastError,
          };
        }

        // Trường hợp hiếm: SV đã ở sẵn trong lớp từ lúc điền Form (amountVnd = 0) nhưng vẫn chuyển 30.000đ
        if (
          !isManualBackup &&
          toeic.toeicStatus === "ALREADY_ENROLLED_COMPLETED" &&
          order.amountVnd === 0
        ) {
          await tx.classMaterialOrder.update({
            where: { id: order.id },
            data: {
              paymentConfirmed: true,
              paymentProvider: params.provider,
              ...(params.gatewayTxId ? { gatewayTxId: params.gatewayTxId } : {}),
              ...(normalizedBankRef ? { bankReferenceCode: normalizedBankRef } : {}),
              ...(params.gatewayPayload !== undefined
                ? { gatewayPayload: params.gatewayPayload }
                : {}),
            },
          });
          await tx.toeicOrder.update({
            where: { id: toeic.id },
            data: {
              matchedTxId: params.gatewayTxId ?? toeic.matchedTxId,
              matchedBankRef: normalizedBankRef ?? toeic.matchedBankRef,
              paidAmountVnd: TOEIC_ORDER_AMOUNT_VND,
              paidAt: toeic.paidAt ?? now,
              lastError:
                "Đã ghi nhận 30.000đ nhưng SV đã ở sẵn trong lớp TOEIC trước đó — Admin kiểm tra hoàn tiền nếu thu dư.",
            },
          });
          const existingStudent = order.userId
            ? await tx.user.findUnique({
                where: { id: order.userId },
                select: { id: true, username: true, fullName: true, email: true },
              })
            : null;
          return {
            alreadyFulfilled: false,
            orderId: order.id,
            orderCode: order.orderCode,
            classLabel: `${order.class.code} — ${order.class.name}`,
            classCode: order.class.code,
            toeicStatus: "ALREADY_ENROLLED_COMPLETED",
            accountAction: "ALREADY_IN_CLASS",
            student: existingStudent,
            toeicEmail: toeic.email,
            toeicFullName: toeic.fullName,
            issuedTempPassword: null as string | null,
            paidAmountVnd: TOEIC_ORDER_AMOUNT_VND,
            lastError:
              "Đã ghi nhận 30.000đ nhưng SV đã ở sẵn trong lớp TOEIC trước đó — cần kiểm tra hoàn tiền nếu thu dư.",
          };
        }

        // Khóa theo MSV để tránh race condition khi SePay & Admin cùng thao tác
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`toeic_msv:${toeic.studentCode.toUpperCase()}`}))`;

        const paidAmount = isManualBackup
          ? params.expectAmountVnd ?? order.amountVnd ?? TOEIC_ORDER_AMOUNT_VND
          : TOEIC_ORDER_AMOUNT_VND;

        const existingUser = await tx.user.findFirst({
          where: {
            username: { equals: toeic.studentCode, mode: "insensitive" },
          },
          select: {
            id: true,
            username: true,
            fullName: true,
            email: true,
            phone: true,
            major: true,
            role: true,
            status: true,
          },
        });

        const basePaymentUpdate = {
          paymentConfirmed: true,
          paymentProvider: params.provider,
          ...(params.gatewayTxId ? { gatewayTxId: params.gatewayTxId } : {}),
          ...(normalizedBankRef ? { bankReferenceCode: normalizedBankRef } : {}),
          ...(params.gatewayPayload !== undefined
            ? { gatewayPayload: params.gatewayPayload }
            : {}),
          ...(params.reviewerId ? { reviewedById: params.reviewerId } : {}),
          reviewedAt: now,
        };

        const markNeedsSupport = async (
          accountAction: string,
          reason: string,
          linkedUserId: string | null = null
        ) => {
          await tx.classMaterialOrder.update({
            where: { id: order.id },
            data: {
              ...basePaymentUpdate,
              status: MaterialOrderStatus.CONFIRMED,
              approvalStatus: "PENDING",
              ...(linkedUserId ? { userId: linkedUserId } : {}),
            },
          });
          await tx.toeicOrder.update({
            where: { id: toeic.id },
            data: {
              toeicStatus: "NEEDS_SUPPORT",
              accountAction,
              matchedTxId: params.gatewayTxId ?? toeic.matchedTxId,
              matchedBankRef: normalizedBankRef ?? toeic.matchedBankRef,
              paidAmountVnd: paidAmount,
              paidAt: toeic.paidAt ?? now,
              lastError: reason,
            },
          });
          return {
            alreadyFulfilled: false,
            orderId: order.id,
            orderCode: order.orderCode,
            classLabel: `${order.class.code} — ${order.class.name}`,
            classCode: order.class.code,
            toeicStatus: "NEEDS_SUPPORT",
            accountAction,
            student: null,
            toeicEmail: toeic.email,
            toeicFullName: toeic.fullName,
            issuedTempPassword: null as string | null,
            paidAmountVnd: paidAmount,
            lastError: reason,
          };
        };

        if (existingUser) {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${existingUser.id} FOR UPDATE`;

          if (existingUser.role !== Role.STUDENT) {
            return markNeedsSupport(
              "ACCOUNT_LOCKED",
              "Đã xác nhận thanh toán nhưng MSV trùng tài khoản Giảng viên/Admin — cần Admin xử lý thủ công."
            );
          }

          const existingEmailNorm = (existingUser.email || "").trim().toLowerCase();
          const submittedEmailNorm = toeic.email.trim().toLowerCase();
          if (
            !isManualBackup &&
            existingEmailNorm &&
            existingEmailNorm !== submittedEmailNorm
          ) {
            return markNeedsSupport(
              "CONFLICT_EMAIL",
              "Đã xác nhận thanh toán 30.000đ nhưng MSV đã có tài khoản gắn Gmail khác — không tự đổi mật khẩu/gửi thông tin, cần Admin đối soát.",
              existingUser.id
            );
          }

          if (
            existingUser.status === "LOCKED" ||
            existingUser.status === "REJECTED"
          ) {
            return markNeedsSupport(
              "ACCOUNT_LOCKED",
              `Đã xác nhận thanh toán nhưng tài khoản ${existingUser.username} đang ở trạng thái ${existingUser.status} — cần Admin kiểm tra.`,
              existingUser.id
            );
          }

          // Kiểm tra đã ở trong lớp TOEIC chưa
          const existingEnrollment = await tx.classEnrollment.findUnique({
            where: {
              classId_studentId: {
                classId: order.classId,
                studentId: existingUser.id,
              },
            },
            select: { id: true, approvalStatus: true, approvedAt: true },
          });

          if (existingEnrollment?.approvalStatus === "APPROVED") {
            const note = params.manualNote
              ? `Admin duyệt tay: ${params.manualNote}`
              : "Sinh viên đã ở sẵn trong lớp TOEIC — ghi nhận đơn hoàn tất, không tạo trùng (kiểm tra hoàn tiền nếu thu dư).";
            await tx.classMaterialOrder.update({
              where: { id: order.id },
              data: {
                ...basePaymentUpdate,
                status: MaterialOrderStatus.CONFIRMED,
                approvalStatus: "APPROVED",
                fulfilledAt: now,
                enrolledAt: existingEnrollment.approvedAt ?? now,
                userId: existingUser.id,
                studentCode: existingUser.username,
              },
            });
            await tx.toeicOrder.update({
              where: { id: toeic.id },
              data: {
                toeicStatus: "ALREADY_ENROLLED_COMPLETED",
                accountAction: "ALREADY_IN_CLASS",
                matchedTxId: params.gatewayTxId ?? toeic.matchedTxId,
                matchedBankRef: normalizedBankRef ?? toeic.matchedBankRef,
                paidAmountVnd: paidAmount,
                paidAt: toeic.paidAt ?? now,
                enrolledAt: existingEnrollment.approvedAt ?? now,
                lastError: note,
              },
            });
            return {
              alreadyFulfilled: false,
              orderId: order.id,
              orderCode: order.orderCode,
              classLabel: `${order.class.code} — ${order.class.name}`,
              classCode: order.class.code,
              toeicStatus: "ALREADY_ENROLLED_COMPLETED",
              accountAction: "ALREADY_IN_CLASS",
              student: {
                id: existingUser.id,
                username: existingUser.username,
                fullName: existingUser.fullName,
                email: existingUser.email || toeic.email,
              },
              toeicEmail: existingUser.email || toeic.email,
              toeicFullName: existingUser.fullName,
              issuedTempPassword: null as string | null,
              paidAmountVnd: paidAmount,
              lastError: note,
            };
          }

          // Chưa ở trong lớp TOEIC -> khóa dòng lớp & kiểm tra sĩ số/mở lớp
          await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${order.classId} FOR UPDATE`;
          const freshClass = await tx.class.findUnique({
            where: { id: order.classId },
            select: {
              id: true,
              code: true,
              name: true,
              isOpen: true,
              maxCapacity: true,
              _count: {
                select: {
                  enrollments: {
                    where: {
                      approvalStatus: "APPROVED",
                      student: { isTestAccount: false },
                    },
                  },
                },
              },
            },
          });
          if (!freshClass) {
            return markNeedsSupport(
              "CLASS_UNAVAILABLE",
              "Đã xác nhận thanh toán nhưng không tìm thấy lớp TOEIC.",
              existingUser.id
            );
          }
          const joinErr = checkClassJoinError({
            code: freshClass.code,
            isOpen: freshClass.isOpen,
            maxCapacity: freshClass.maxCapacity,
            currentCount: freshClass._count.enrollments,
          });
          if (joinErr) {
            return markNeedsSupport(
              "CLASS_UNAVAILABLE",
              `Đã xác nhận thanh toán nhưng chưa thể vào lớp TOEIC: ${joinErr}`,
              existingUser.id
            );
          }

          // GIỮ NGUYÊN mật khẩu cũ; chỉ kích hoạt nếu đang PENDING và điền bổ sung thông tin trống
          const updateUserFields: Prisma.UserUncheckedUpdateInput = {};
          if (existingUser.status === "PENDING") {
            updateUserFields.status = "ACTIVE";
            updateUserFields.approvedAt = now;
            updateUserFields.approvedById = params.reviewerId ?? null;
          }
          if (!existingUser.email && toeic.email) updateUserFields.email = toeic.email;
          if (!existingUser.phone && toeic.phone) updateUserFields.phone = toeic.phone;
          if (!existingUser.major && toeic.major) updateUserFields.major = toeic.major;
          if (Object.keys(updateUserFields).length > 0) {
            await tx.user.update({
              where: { id: existingUser.id },
              data: updateUserFields,
            });
          }

          if (existingEnrollment) {
            await tx.classEnrollment.update({
              where: { id: existingEnrollment.id },
              data: {
                approvalStatus: "APPROVED",
                approvedAt: now,
                approvedById: params.reviewerId ?? null,
                rejectedAt: null,
                rejectedById: null,
                rejectionReason: null,
                sourceOrderId: order.id,
                batchId: null,
                expiresAt: null,
                requestSource: "PAYMENT_ORDER",
                requestName: toeic.fullName,
                requestEmail: toeic.email,
                requestPhone: toeic.phone,
                requestMajor: toeic.major,
              },
            });
          } else {
            await tx.classEnrollment.create({
              data: {
                classId: freshClass.id,
                studentId: existingUser.id,
                batchId: null,
                expiresAt: null,
                sourceOrderId: order.id,
                approvalStatus: "APPROVED",
                approvedAt: now,
                approvedById: params.reviewerId ?? null,
                requestSource: "PAYMENT_ORDER",
                requestedAt: now,
                requestName: toeic.fullName,
                requestEmail: toeic.email,
                requestPhone: toeic.phone,
                requestMajor: toeic.major,
              },
            });
          }

          await tx.classMaterialOrder.update({
            where: { id: order.id },
            data: {
              ...basePaymentUpdate,
              status: MaterialOrderStatus.CONFIRMED,
              approvalStatus: "APPROVED",
              fulfilledAt: now,
              enrolledAt: now,
              userId: existingUser.id,
              studentCode: existingUser.username,
              rejectionReason: null,
            },
          });

          await tx.toeicOrder.update({
            where: { id: toeic.id },
            data: {
              toeicStatus: "ENROLLED_EXISTING_ACCOUNT",
              accountAction: "USED_EXISTING",
              matchedTxId: params.gatewayTxId ?? toeic.matchedTxId,
              matchedBankRef: normalizedBankRef ?? toeic.matchedBankRef,
              paidAmountVnd: paidAmount,
              paidAt: toeic.paidAt ?? now,
              enrolledAt: now,
              lastError: params.manualNote
                ? `Admin duyệt tay: ${params.manualNote}`
                : null,
            },
          });

          return {
            alreadyFulfilled: false,
            orderId: order.id,
            orderCode: order.orderCode,
            classLabel: `${freshClass.code} — ${freshClass.name}`,
            classCode: freshClass.code,
            toeicStatus: "ENROLLED_EXISTING_ACCOUNT",
            accountAction: "USED_EXISTING",
            student: {
              id: existingUser.id,
              username: existingUser.username,
              fullName: existingUser.fullName,
              email: existingUser.email || toeic.email,
            },
            toeicEmail: existingUser.email || toeic.email,
            toeicFullName: existingUser.fullName,
            issuedTempPassword: null as string | null,
            paidAmountVnd: paidAmount,
            lastError: null as string | null,
          };
        }

        // MSV chưa có tài khoản -> khóa lớp TOEIC & tạo tài khoản mới theo MSV
        await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${order.classId} FOR UPDATE`;
        const freshClass = await tx.class.findUnique({
          where: { id: order.classId },
          select: {
            id: true,
            code: true,
            name: true,
            isOpen: true,
            maxCapacity: true,
            _count: {
              select: {
                enrollments: {
                  where: {
                    approvalStatus: "APPROVED",
                    student: { isTestAccount: false },
                  },
                },
              },
            },
          },
        });
        if (!freshClass) {
          return markNeedsSupport(
            "CLASS_UNAVAILABLE",
            "Đã xác nhận thanh toán nhưng không tìm thấy lớp TOEIC."
          );
        }
        const joinErr = checkClassJoinError({
          code: freshClass.code,
          isOpen: freshClass.isOpen,
          maxCapacity: freshClass.maxCapacity,
          currentCount: freshClass._count.enrollments,
        });
        if (joinErr) {
          return markNeedsSupport(
            "CLASS_UNAVAILABLE",
            `Đã xác nhận thanh toán nhưng chưa thể tạo ghi danh vào lớp TOEIC: ${joinErr}`
          );
        }

        const tempPassword = generateRandomTempPassword(10);
        const passwordHash = await hashPassword(tempPassword);
        const newUser = await tx.user.create({
          data: {
            fullName: toeic.fullName,
            username: toeic.studentCode,
            email: toeic.email,
            phone: toeic.phone,
            major: toeic.major,
            passwordHash,
            role: Role.STUDENT,
            status: "ACTIVE",
            registrationSource: "PAYMENT_ORDER",
            approvedAt: now,
            approvedById: params.reviewerId ?? null,
            isDefaultPassword: true,
            mustChangePassword: true,
            mustCompleteProfile: false,
          },
          select: { id: true, username: true, fullName: true, email: true },
        });

        await tx.classEnrollment.create({
          data: {
            classId: freshClass.id,
            studentId: newUser.id,
            batchId: null,
            expiresAt: null,
            sourceOrderId: order.id,
            approvalStatus: "APPROVED",
            approvedAt: now,
            approvedById: params.reviewerId ?? null,
            requestSource: "PAYMENT_ORDER",
            requestedAt: now,
            requestName: toeic.fullName,
            requestEmail: toeic.email,
            requestPhone: toeic.phone,
            requestMajor: toeic.major,
          },
        });

        await tx.classMaterialOrder.update({
          where: { id: order.id },
          data: {
            ...basePaymentUpdate,
            status: MaterialOrderStatus.CONFIRMED,
            approvalStatus: "APPROVED",
            fulfilledAt: now,
            enrolledAt: now,
            userId: newUser.id,
            studentCode: newUser.username,
            rejectionReason: null,
          },
        });

        await tx.toeicOrder.update({
          where: { id: toeic.id },
          data: {
            toeicStatus: "ENROLLED_NEW_ACCOUNT",
            accountAction: "CREATED_NEW",
            matchedTxId: params.gatewayTxId ?? toeic.matchedTxId,
            matchedBankRef: normalizedBankRef ?? toeic.matchedBankRef,
            paidAmountVnd: paidAmount,
            paidAt: toeic.paidAt ?? now,
            enrolledAt: now,
            lastError: params.manualNote
              ? `Admin duyệt tay: ${params.manualNote}`
              : null,
          },
        });

        return {
          alreadyFulfilled: false,
          orderId: order.id,
          orderCode: order.orderCode,
          classLabel: `${freshClass.code} — ${freshClass.name}`,
          classCode: freshClass.code,
          toeicStatus: "ENROLLED_NEW_ACCOUNT",
          accountAction: "CREATED_NEW",
          student: {
            id: newUser.id,
            username: newUser.username,
            fullName: newUser.fullName,
            email: newUser.email || toeic.email,
          },
          toeicEmail: newUser.email || toeic.email,
          toeicFullName: newUser.fullName,
          issuedTempPassword: tempPassword,
          paidAmountVnd: paidAmount,
          lastError: null as string | null,
        };
      },
      { maxWait: 10000, timeout: 15000 }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new ToeicOrderError(
        409,
        "Mã giao dịch ngân hàng này đã được sử dụng cho đơn khác hoặc tài khoản MSV vừa được tạo song song."
      );
    }
    throw err;
  }

  // Không xóa cache 30 phút của trang chủ / Bảng Phong Thần / đăng ký
  if (!txResult.alreadyFulfilled) {
    revalidateCacheTagsNow(CACHE_TAGS.classes, CACHE_TAGS.studentStatusCounts);
  }

  let emailDelivered = false;
  let emailStatus: string | null = null;

  if (
    !txResult.alreadyFulfilled &&
    txResult.student &&
    txResult.toeicStatus !== "NEEDS_SUPPORT"
  ) {
    const { absoluteUrl: lookupUrl } = buildToeicOrderLookupUrl(
      txResult.orderCode
    );
    const targetEmail = txResult.student.email || txResult.toeicEmail;

    let delivery: {
      delivered: boolean;
      status: string;
      error?: string;
    } | null = null;

    if (
      txResult.toeicStatus === "ENROLLED_NEW_ACCOUNT" &&
      txResult.issuedTempPassword
    ) {
      delivery = await sendToeicAccountIssuedEmail({
        orderId: txResult.orderId,
        orderCode: txResult.orderCode,
        userId: txResult.student.id,
        email: targetEmail,
        fullName: txResult.student.fullName,
        username: txResult.student.username,
        tempPassword: txResult.issuedTempPassword,
        classLabel: txResult.classLabel,
        lookupUrl,
      }).catch((e) => ({
        delivered: false,
        status: "FAILED",
        error: e instanceof Error ? e.message : "Gửi Gmail thất bại",
      }));
    } else if (txResult.toeicStatus === "ENROLLED_EXISTING_ACCOUNT") {
      delivery = await sendToeicExistingAccountEnrolledEmail({
        orderId: txResult.orderId,
        orderCode: txResult.orderCode,
        userId: txResult.student.id,
        email: targetEmail,
        fullName: txResult.student.fullName,
        username: txResult.student.username,
        classLabel: txResult.classLabel,
        lookupUrl,
      }).catch((e) => ({
        delivered: false,
        status: "FAILED",
        error: e instanceof Error ? e.message : "Gửi Gmail thất bại",
      }));
    } else if (txResult.toeicStatus === "ALREADY_ENROLLED_COMPLETED") {
      delivery = await sendToeicAlreadyEnrolledEmail({
        orderId: txResult.orderId,
        orderCode: txResult.orderCode,
        userId: txResult.student.id,
        email: targetEmail,
        fullName: txResult.student.fullName,
        username: txResult.student.username,
        classLabel: txResult.classLabel,
        paidAmountVnd: txResult.paidAmountVnd,
        lookupUrl,
      }).catch((e) => ({
        delivered: false,
        status: "FAILED",
        error: e instanceof Error ? e.message : "Gửi Gmail thất bại",
      }));
    }

    if (delivery) {
      emailDelivered =
        delivery.delivered ||
        delivery.status === "DEDUP_SENT" ||
        delivery.status === "ALREADY_SENT";
      emailStatus = delivery.status;
      const errText = emailDelivered
        ? null
        : (delivery.error || `Gửi Gmail không thành công (${delivery.status})`).slice(
            0,
            400
          );

      await prisma.toeicOrder.update({
        where: { orderId: txResult.orderId },
        data: {
          resultEmailStatus: delivery.status,
          ...(emailDelivered ? { resultEmailSentAt: new Date() } : {}),
          resultEmailError: errText,
          ...(!emailDelivered &&
          txResult.toeicStatus !== "ALREADY_ENROLLED_COMPLETED"
            ? {
                toeicStatus: "EMAIL_FAILED",
                lastError: `Đã vào lớp nhưng lỗi gửi Gmail: ${errText || delivery.status}`,
              }
            : {}),
        },
      });

      if (
        !emailDelivered &&
        txResult.toeicStatus !== "ALREADY_ENROLLED_COMPLETED"
      ) {
        return {
          ok: true,
          alreadyFulfilled: false,
          orderId: txResult.orderId,
          orderCode: txResult.orderCode,
          toeicStatus: "EMAIL_FAILED",
          accountAction: txResult.accountAction,
          studentId: txResult.student.id,
          studentUsername: txResult.student.username,
          enrolledClassCode: txResult.classCode,
          emailStatus,
          emailDelivered: false,
          message: `Đã xử lý vào lớp TOEIC cho ${txResult.student.username}, nhưng gửi Gmail thất bại (${delivery.status}). Admin kiểm tra và bấm Gửi lại Gmail.`,
        };
      }
    }
  }

  return {
    ok: true,
    alreadyFulfilled: txResult.alreadyFulfilled,
    orderId: txResult.orderId,
    orderCode: txResult.orderCode,
    toeicStatus: txResult.toeicStatus,
    accountAction: txResult.accountAction,
    studentId: txResult.student?.id ?? null,
    studentUsername: txResult.student?.username ?? null,
    enrolledClassCode: txResult.classCode,
    emailStatus,
    emailDelivered,
    message: txResult.alreadyFulfilled
      ? `Đơn TOEIC ${txResult.orderCode} đã được xử lý trước đó — bỏ qua an toàn.`
      : txResult.toeicStatus === "ENROLLED_NEW_ACCOUNT"
      ? `Đã tạo tài khoản ${txResult.student?.username}, duyệt vào lớp TOEIC và gửi Gmail mật khẩu tạm.`
      : txResult.toeicStatus === "ENROLLED_EXISTING_ACCOUNT"
      ? `Đã giữ mật khẩu cũ của ${txResult.student?.username}, duyệt thêm vào lớp TOEIC và gửi Gmail xác nhận.`
      : txResult.toeicStatus === "ALREADY_ENROLLED_COMPLETED"
      ? `Tài khoản ${txResult.student?.username} đã ở sẵn trong lớp TOEIC — ghi nhận hoàn tất, không tạo trùng.`
      : txResult.lastError || "Đơn cần Admin/CSKH kiểm tra thủ công.",
  };
}

/**
 * Gửi Gmail hướng dẫn thanh toán (QR/mã đơn 30.000đ) và lưu trạng thái gửi ngay trên ToeicOrder.
 */
export async function dispatchToeicPaymentEmail(params: {
  orderId: string;
  orderCode: string;
  email: string;
  fullName: string;
  studentCode: string;
  dedupSuffix?: string;
}): Promise<{ delivered: boolean; status: string; error?: string }> {
  const { absoluteUrl: lookupUrl } = buildToeicOrderLookupUrl(params.orderCode);
  const vietQrUrl = buildVietQrImageUrl({
    amountVnd: TOEIC_ORDER_AMOUNT_VND,
    orderCode: params.orderCode,
  });
  const bankInfoText = formatBankInfoSummary();

  const res = await sendToeicPaymentInstructionsEmail({
    orderId: params.orderId,
    orderCode: params.orderCode,
    email: params.email,
    fullName: params.fullName,
    studentCode: params.studentCode,
    amountVnd: TOEIC_ORDER_AMOUNT_VND,
    vietQrUrl,
    bankInfoText,
    lookupUrl,
    dedupSuffix: params.dedupSuffix,
  }).catch((e) => ({
    delivered: false,
    status: "FAILED",
    error: e instanceof Error ? e.message : "Gửi Gmail thất bại",
  }));

  const delivered =
    res.delivered || res.status === "DEDUP_SENT" || res.status === "ALREADY_SENT";
  const errText = delivered
    ? null
    : (res.error || `Gửi Gmail không thành công (${res.status})`).slice(0, 400);

  await prisma.toeicOrder.update({
    where: { orderId: params.orderId },
    data: {
      paymentEmailStatus: res.status,
      ...(delivered ? { paymentEmailSentAt: new Date() } : {}),
      paymentEmailError: errText,
    },
  });

  return { delivered, status: res.status, error: errText ?? undefined };
}

/**
 * Dành riêng cho Admin gửi lại Gmail khi bị lỗi/bounce sau khi sửa địa chỉ Gmail.
 * Tuyệt đối không trả mật khẩu tạm về Admin API hay ghi log.
 */
export async function resendToeicOrderEmailForAdmin(params: {
  orderId: string;
  kind: "payment" | "result";
}): Promise<{ ok: boolean; status: string; message: string }> {
  const order = await prisma.classMaterialOrder.findUnique({
    where: { id: params.orderId },
    include: {
      toeicOrder: true,
      class: { select: { code: true, name: true } },
      user: {
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          isDefaultPassword: true,
          mustChangePassword: true,
        },
      },
    },
  });
  if (!order || !order.toeicOrder) {
    throw new ToeicOrderError(404, "Không tìm thấy đơn lớp TOEIC.");
  }

  const toeic = order.toeicOrder;
  const targetEmail = normalizeOptionalEmail(toeic.email);
  if (!targetEmail) {
    throw new ToeicOrderError(400, "Gmail trên đơn không hợp lệ. Vui lòng sửa Gmail trước.");
  }

  if (await hasPermanentBounce(targetEmail)) {
    throw new ToeicOrderError(
      400,
      `Gmail ${targetEmail} đã báo lỗi vĩnh viễn (không tồn tại). Hãy sửa sang Gmail khác trước khi gửi lại.`
    );
  }

  const pacing = await checkGlobalEmailBurstPacing({
    maxPerMinute: getGmailSafeLimits().perMinuteLimit,
  });
  if (!pacing.allowed) {
    throw new ToeicOrderError(
      429,
      "Hệ thống đang xếp hàng gửi đều qua Gmail. Vui lòng thử lại sau ít giây."
    );
  }

  const suffix = `retry-${Date.now()}`;

  if (params.kind === "payment") {
    const res = await dispatchToeicPaymentEmail({
      orderId: order.id,
      orderCode: order.orderCode,
      email: targetEmail,
      fullName: toeic.fullName,
      studentCode: toeic.studentCode,
      dedupSuffix: suffix,
    });
    if (!res.delivered) {
      throw new ToeicOrderError(
        res.status === "PERMANENT_FAILURE" ? 400 : 500,
        res.error || `Không gửi được Gmail hướng dẫn thanh toán (${res.status}).`
      );
    }
    return {
      ok: true,
      status: res.status,
      message: "Đã gửi lại Gmail hướng dẫn thanh toán & mã QR TOEIC.",
    };
  }

  if (!order.user) {
    throw new ToeicOrderError(
      400,
      "Đơn chưa gắn tài khoản sinh viên — chưa thể gửi Gmail kết quả vào lớp."
    );
  }

  const { absoluteUrl: lookupUrl } = buildToeicOrderLookupUrl(order.orderCode);
  const classLabel = `${order.class.code} — ${order.class.name}`;
  let res: { delivered: boolean; status: string; error?: string };

  if (
    toeic.accountAction === "ALREADY_IN_CLASS" ||
    toeic.toeicStatus === "ALREADY_ENROLLED_COMPLETED"
  ) {
    res = await sendToeicAlreadyEnrolledEmail({
      orderId: order.id,
      orderCode: order.orderCode,
      userId: order.user.id,
      email: targetEmail,
      fullName: order.user.fullName,
      username: order.user.username,
      classLabel,
      paidAmountVnd: toeic.paidAmountVnd,
      lookupUrl,
      dedupSuffix: suffix,
    });
  } else if (
    toeic.accountAction === "CREATED_NEW" &&
    order.user.isDefaultPassword &&
    order.user.mustChangePassword
  ) {
    // Tạo mật khẩu tạm mới chỉ gửi vào Gmail sinh viên (không trả về cho Admin)
    const freshPassword = generateRandomTempPassword(10);
    res = await sendToeicAccountIssuedEmail({
      orderId: order.id,
      orderCode: order.orderCode,
      userId: order.user.id,
      email: targetEmail,
      fullName: order.user.fullName,
      username: order.user.username,
      tempPassword: freshPassword,
      classLabel,
      lookupUrl,
      dedupSuffix: suffix,
    });
    if (res.delivered) {
      const passwordHash = await hashPassword(freshPassword);
      await prisma.user.update({
        where: { id: order.user.id },
        data: {
          passwordHash,
          isDefaultPassword: true,
          mustChangePassword: true,
          tokenVersion: { increment: 1 },
        },
      });
    }
  } else {
    res = await sendToeicExistingAccountEnrolledEmail({
      orderId: order.id,
      orderCode: order.orderCode,
      userId: order.user.id,
      email: targetEmail,
      fullName: order.user.fullName,
      username: order.user.username,
      classLabel,
      lookupUrl,
      dedupSuffix: suffix,
    });
  }

  const delivered =
    res.delivered || res.status === "DEDUP_SENT" || res.status === "ALREADY_SENT";
  const nextStatus =
    delivered && toeic.toeicStatus === "EMAIL_FAILED"
      ? toeic.accountAction === "CREATED_NEW"
        ? "ENROLLED_NEW_ACCOUNT"
        : "ENROLLED_EXISTING_ACCOUNT"
      : toeic.toeicStatus;

  await prisma.toeicOrder.update({
    where: { orderId: order.id },
    data: {
      toeicStatus: nextStatus,
      resultEmailStatus: res.status,
      ...(delivered ? { resultEmailSentAt: new Date() } : {}),
      resultEmailError: delivered
        ? null
        : (res.error || `Gửi lỗi (${res.status})`).slice(0, 400),
      ...(delivered && toeic.toeicStatus === "EMAIL_FAILED"
        ? { lastError: null }
        : {}),
    },
  });

  if (!delivered) {
    throw new ToeicOrderError(
      res.status === "PERMANENT_FAILURE" ? 400 : 500,
      res.error || `Không gửi lại được Gmail (${res.status}).`
    );
  }

  return {
    ok: true,
    status: res.status,
    message:
      toeic.accountAction === "CREATED_NEW" &&
      order.user.isDefaultPassword &&
      order.user.mustChangePassword
        ? "Đã cấp mật khẩu tạm mới và gửi Gmail riêng tới sinh viên."
        : "Đã gửi lại Gmail xác nhận vào lớp TOEIC.",
  };
}

/**
 * Tạo bản ghi ClassMaterialOrder + ToeicOrder cho sinh viên đã ở trong lớp TOEIC
 * hoặc bị xung đột dữ liệu (không mất đơn).
 */
export async function createSpecialToeicOrderTx(params: {
  tx: Prisma.TransactionClient;
  classId: string;
  parsed: ParsedToeicFormPayload;
  orderCode: string;
  toeicStatus: "ALREADY_ENROLLED_COMPLETED" | "NEEDS_SUPPORT";
  accountAction: string;
  lastError: string;
  linkedUserId?: string | null;
  amountVnd: number;
  orderStatus: MaterialOrderStatus;
  approvalStatus: "PENDING" | "APPROVED";
  enrolledAt?: Date | null;
  ipAddress?: string | null;
}) {
  const now = new Date();
  const buyerContact = formatBuyerContact({
    phone: params.parsed.phone,
    email: params.parsed.email,
  });
  const order = await params.tx.classMaterialOrder.create({
    data: {
      orderCode: params.orderCode,
      classId: params.classId,
      batchId: null,
      orderType: MaterialOrderType.SINGLE_MODULE,
      paymentProvider: PaymentProvider.SEPAY_VIETQR,
      userId: params.linkedUserId ?? null,
      buyerName: params.parsed.fullName,
      buyerContact,
      studentCode: params.parsed.studentCode,
      note: `Google Form TOEIC${
        params.parsed.studentClassName
          ? ` · Lớp: ${params.parsed.studentClassName}`
          : ""
      }`,
      amountVnd: params.amountVnd,
      paymentConfirmed: false,
      status: params.orderStatus,
      approvalStatus: params.approvalStatus,
      fulfilledAt:
        params.orderStatus === MaterialOrderStatus.CONFIRMED ? now : null,
      enrolledAt: params.enrolledAt ?? null,
    },
    select: { id: true, orderCode: true },
  });

  const toeic = await params.tx.toeicOrder.create({
    data: {
      orderId: order.id,
      idempotencyKey: params.parsed.idempotencyKey,
      spreadsheetId: params.parsed.spreadsheetId,
      sheetName: params.parsed.sheetName,
      sheetRow: params.parsed.sheetRow,
      formSubmittedAt: params.parsed.submittedAt,
      fullName: params.parsed.fullName,
      studentCode: params.parsed.studentCode,
      email: params.parsed.email,
      phone: params.parsed.phone,
      major: params.parsed.major,
      studentClassName: params.parsed.studentClassName,
      registrationConfirmed: params.parsed.registrationConfirmed,
      billUrl: params.parsed.billUrl,
      toeicStatus: params.toeicStatus,
      accountAction: params.accountAction,
      enrolledAt: params.enrolledAt ?? null,
      lastError: params.lastError,
      ipAddress: params.ipAddress ?? null,
    },
    select: { id: true, toeicStatus: true },
  });

  return { order, toeic };
}
