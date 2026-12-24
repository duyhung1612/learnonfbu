import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { canUserManageClass } from "@/lib/class-service";
import { createMomoWalletPayment } from "@/lib/payments/momo";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";
import { extractClientIp } from "@/lib/client-ip";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const createMomoSchema = z.object({
  orderCode: z.string().trim().min(3, "Thiếu mã đơn hàng."),
  statusToken: z.string().trim().optional(),
});

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `momo_create:${ip}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn tạo giao dịch MoMo quá nhanh, vui lòng đợi ít giây.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createMomoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }

  const [sessionUser, order] = await Promise.all([
    getCurrentUser().catch(() => null),
    prisma.classMaterialOrder.findUnique({
      where: { orderCode: parsed.data.orderCode.toUpperCase() },
      include: {
        class: { select: { code: true, name: true, teacherId: true } },
        extraClass: { select: { teacherId: true } },
        toeicOrder: { select: { id: true } },
      },
    }),
  ]);

  const isOwner =
    Boolean(order) &&
    Boolean(sessionUser) &&
    (order!.userId === sessionUser!.id ||
      sessionUser!.role === "ADMIN" ||
      (sessionUser!.role === "TEACHER" &&
        (canUserManageClass(sessionUser!, order!.class) ||
          (order!.extraClass &&
            canUserManageClass(sessionUser!, order!.extraClass)))));
  const hasValidToken = Boolean(
    order &&
      parsed.data.statusToken &&
      verifyOrderStatusToken(order.orderCode, parsed.data.statusToken)
  );

  if (!order || (!isOwner && !hasValidToken)) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn hàng hoặc bạn không có quyền khởi tạo thanh toán cho đơn này." },
      { status: 403 }
    );
  }

  if (order.toeicOrder) {
    return NextResponse.json(
      {
        error:
          "Đơn lớp TOEIC hiện chỉ hỗ trợ chuyển khoản VietQR / SePay đúng 30.000đ.",
      },
      { status: 400 }
    );
  }

  if (order.status === "CONFIRMED") {
    return NextResponse.json(
      { error: "Đơn hàng này đã được thanh toán và xác nhận trước đó." },
      { status: 409 }
    );
  }
  if (order.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn hàng đã bị hủy." },
      { status: 400 }
    );
  }
  if (!order.amountVnd || order.amountVnd < 1000) {
    return NextResponse.json(
      { error: "Số tiền đơn hàng không hợp lệ (tối thiểu 1.000đ)." },
      { status: 400 }
    );
  }

  const rawSiteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "") ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL.trim()}`
      : "") ||
    "https://learnonfbu.vercel.app";
  const origin = rawSiteUrl.replace(/\/+$/, "");

  const momoRes = await createMomoWalletPayment({
    orderCode: order.orderCode,
    amountVnd: order.amountVnd,
    orderInfo: `Learn on FBU - ${order.class.code} - ${order.orderCode}`,
    redirectUrl: `${origin.replace(/\/+$/, "")}/student?order=${encodeURIComponent(
      order.orderCode
    )}`,
    ipnUrl: `${origin.replace(/\/+$/, "")}/api/payments/webhook/momo`,
  });

  if (!momoRes.ok) {
    return NextResponse.json(
      { error: momoRes.error || "Không thể khởi tạo cổng MoMo." },
      { status: 502 }
    );
  }

  await prisma.classMaterialOrder.update({
    where: { id: order.id },
    data: { paymentProvider: "MOMO" },
  });

  return NextResponse.json({
    ok: true,
    orderCode: order.orderCode,
    payUrl: momoRes.payUrl,
    qrCodeUrl: momoRes.qrCodeUrl,
    deeplink: momoRes.deeplink,
    isProduction: momoRes.isProduction,
  });
}
