import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getProfileCheckState } from "@/lib/app-settings";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

/**
 * Xác nhận "Thông tin của tôi đã đúng" cho đợt kiểm tra thông tin hiện tại
 * (vẫn xác nhận được ngay cả khi Ngành học và SĐT Zalo đang bỏ trống).
 */
export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `profile_confirm:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  try {
    const profileCheck = await getProfileCheckState();
    const now = new Date();
    const updated = await prisma.user.update({
      where: { id: guard.user.id },
      data: {
        profileVerifiedVersion: profileCheck.version,
        profileVerifiedAt: now,
      },
      select: {
        profileVerifiedVersion: true,
        profileVerifiedAt: true,
        major: true,
        phone: true,
      },
    });

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "CONFIRM_PROFILE_INFO",
      detail: `Xác nhận thông tin cá nhân đã đúng (Đợt #${profileCheck.version}${
        updated.major ? " · có ngành" : " · trống ngành"
      }${updated.phone ? " · có Zalo" : " · trống Zalo"})`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      ok: true,
      profileVerifiedVersion: updated.profileVerifiedVersion,
      profileVerifiedAt: updated.profileVerifiedAt
        ? updated.profileVerifiedAt.toISOString()
        : now.toISOString(),
      message: "Đã xác nhận thông tin cá nhân của bạn là chính xác!",
    });
  } catch (err) {
    console.error("Confirm profile review error:", err);
    return NextResponse.json(
      { error: "Không thể xác nhận thông tin lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
