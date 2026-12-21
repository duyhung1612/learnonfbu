import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  isValidVietnamPhone,
  normalizeVietnamPhoneInput,
  validateBuyerEmailField,
} from "@/lib/class-materials";
import { normalizeOptionalEmail } from "@/lib/email-utils";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const completeProfileSchema = z.object({
  phone: z.string().trim().max(20, "Số điện thoại quá dài."),
  email: z.string().trim().max(120, "Gmail tối đa 120 ký tự."),
});

/**
 * Bổ sung SĐT/Gmail còn thiếu cho tài khoản cấp tự động từ đơn mua khách.
 * Chỉ gỡ cờ mustCompleteProfile khi đã đủ cả hai thông tin.
 */
export async function POST(request: Request) {
  const guard = await guardApi(undefined, { allowForcePasswordChange: true });
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = completeProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin chưa hợp lệ." },
        { status: 400 }
      );
    }

    const phone = normalizeVietnamPhoneInput(parsed.data.phone);
    if (!isValidVietnamPhone(phone)) {
      return NextResponse.json(
        {
          error:
            "Số điện thoại Việt Nam phải gồm 10 số, bắt đầu bằng số 0 (VD: 0912345678).",
        },
        { status: 400 }
      );
    }

    const emailError = validateBuyerEmailField(parsed.data.email);
    const email = normalizeOptionalEmail(parsed.data.email);
    if (emailError || !email) {
      return NextResponse.json(
        { error: emailError || "Gmail chưa đúng định dạng email." },
        { status: 400 }
      );
    }

    const dupContact = await prisma.user.findFirst({
      where: {
        id: { not: guard.user.id },
        OR: [
          { phone },
          { email: { equals: email, mode: "insensitive" } },
        ],
      },
      select: { phone: true, email: true },
    });
    if (dupContact) {
      return NextResponse.json(
        {
          error:
            dupContact.phone === phone
              ? "Số điện thoại này đã gắn với một tài khoản khác."
              : "Địa chỉ Gmail này đã gắn với một tài khoản khác.",
        },
        { status: 409 }
      );
    }

    const updated = await prisma.user.update({
      where: { id: guard.user.id },
      data: { phone, email, mustCompleteProfile: false },
      select: { id: true, username: true, phone: true, email: true },
    });

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "COMPLETE_PROFILE",
      detail: "Bổ sung SĐT/Gmail cho tài khoản cấp từ đơn mua khách",
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      ok: true,
      phone: updated.phone,
      email: updated.email,
      message: "Đã lưu thông tin liên hệ. Bạn có thể vào học ngay.",
    });
  } catch (err) {
    console.error("Complete profile error:", err);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." },
      { status: 500 }
    );
  }
}
