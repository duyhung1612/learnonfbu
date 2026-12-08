import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { normalizeUsername } from "@/lib/auth/password";
import { extractClientIp, extractXffChain, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

const createMaterialOrderSchema = z.object({
  classId: z.string().trim().min(1, "Thiếu thông tin lớp học phần."),
  buyerName: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự).")
    .max(100, "Họ và tên tối đa 100 ký tự."),
  buyerContact: z
    .string()
    .trim()
    .min(4, "Vui lòng nhập số điện thoại, Zalo hoặc email liên hệ.")
    .max(120, "Thông tin liên hệ tối đa 120 ký tự."),
  studentCode: z
    .string()
    .trim()
    .max(30, "Mã sinh viên tối đa 30 ký tự.")
    .optional()
    .nullable(),
  note: z
    .string()
    .trim()
    .max(400, "Ghi chú tối đa 400 ký tự.")
    .optional()
    .nullable(),
  paymentConfirmed: z.boolean().optional().default(false),
  turnstileToken: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const xffChain = extractXffChain(request);
  const burst = await consumeDistributedRateLimit({
    key: `public_material_order:${clientIp}`,
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createMaterialOrderSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: issue?.message || "Thông tin đăng ký mua tài liệu không hợp lệ.",
        field: issue?.path?.[0] ? String(issue.path[0]) : undefined,
      },
      { status: 400 }
    );
  }

  const turnstile = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    remoteIp: clientIp,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Xác minh bảo mật thất bại." },
      { status: 400 }
    );
  }

  const [cls, currentUser, settings] = await Promise.all([
    prisma.class.findUnique({
      where: { id: parsed.data.classId },
      select: {
        id: true,
        code: true,
        name: true,
        materialPurchaseEnabled: true,
        materialPrice: true,
        materialPaymentNote: true,
      },
    }),
    getCurrentUser().catch(() => null),
    getAppSettings(),
  ]);

  if (!cls) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần đã chọn." },
      { status: 404 }
    );
  }

  if (!cls.materialPurchaseEnabled) {
    return NextResponse.json(
      { error: `Lớp ${cls.code} hiện chưa mở đăng ký mua tài liệu.` },
      { status: 400 }
    );
  }

  const safeClassPrefix = cls.code.replace(/[^A-Za-z0-9]/g, "").slice(0, 6) || "FBU";
  const randomSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const orderCode = `TL-${safeClassPrefix}-${randomSuffix}`;
  const amountVnd =
    typeof cls.materialPrice === "number" && cls.materialPrice > 0
      ? cls.materialPrice
      : null;

  const normalizedStudentCode = parsed.data.studentCode?.trim()
    ? normalizeUsername(parsed.data.studentCode)
    : null;

  const created = await prisma.classMaterialOrder.create({
    data: {
      orderCode,
      classId: cls.id,
      userId: currentUser?.id ?? null,
      buyerName: parsed.data.buyerName,
      buyerContact: parsed.data.buyerContact,
      studentCode: normalizedStudentCode,
      note: parsed.data.note?.trim() || null,
      amountVnd,
      paymentConfirmed: Boolean(parsed.data.paymentConfirmed),
      status: "PENDING",
    },
    select: {
      id: true,
      orderCode: true,
      buyerName: true,
      buyerContact: true,
      studentCode: true,
      amountVnd: true,
      paymentConfirmed: true,
      status: true,
      createdAt: true,
    },
  });

  recordAccessLogAsync({
    userId: currentUser?.id ?? null,
    username: currentUser?.username ?? normalizedStudentCode ?? "GUEST",
    action: "PUBLIC_MATERIAL_ORDER",
    detail: `Đăng ký mua tài liệu & vào lớp ${cls.code} (${created.orderCode})${
      created.paymentConfirmed ? " [Đã báo CK]" : ""
    } — ${parsed.data.buyerName}`,
    ipAddress: clientIp === "unknown" ? null : clientIp,
    xffChain,
  });

  return NextResponse.json(
    {
      ok: true,
      order: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        classCode: cls.code,
        className: cls.name,
        paymentNote:
          cls.materialPaymentNote || settings.supportBankInfo || null,
      },
      message: `Đã ghi nhận yêu cầu mua tài liệu lớp ${cls.code} (${created.orderCode}).`,
    },
    { status: 201 }
  );
}
