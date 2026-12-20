import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { getProfileCheckCampaignStats } from "@/lib/app-settings";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

/**
 * Admin bật đợt thông báo kiểm tra thông tin cá nhân mới cho toàn bộ sinh viên
 * (tăng profileCheckVersion thêm 1, không cần sửa code).
 */
export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  try {
    const now = new Date();
    const updated = await prisma.appSetting.upsert({
      where: { id: "default" },
      update: {
        profileCheckEnabled: true,
        profileCheckVersion: { increment: 1 },
        profileCheckStartedAt: now,
      },
      create: {
        id: "default",
        profileCheckEnabled: true,
        profileCheckVersion: 2,
        profileCheckStartedAt: now,
      },
      select: {
        profileCheckEnabled: true,
        profileCheckVersion: true,
        profileCheckStartedAt: true,
      },
    });

    revalidateCacheTagsNow(CACHE_TAGS.appSettings);

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ADMIN_LAUNCH_PROFILE_CHECK",
      detail: `Bật đợt kiểm tra thông tin cá nhân mới (Đợt #${updated.profileCheckVersion}) cho toàn bộ sinh viên`,
      ...extractClientIpInfo(request),
    });

    const stats = await getProfileCheckCampaignStats(updated.profileCheckVersion);

    return NextResponse.json({
      ok: true,
      profileCheckEnabled: updated.profileCheckEnabled,
      profileCheckVersion: updated.profileCheckVersion,
      profileCheckStartedAt: updated.profileCheckStartedAt
        ? updated.profileCheckStartedAt.toISOString()
        : now.toISOString(),
      stats,
      message: `Đã bật đợt kiểm tra thông tin cá nhân mới (Đợt #${updated.profileCheckVersion}). Toàn bộ sinh viên sẽ được yêu cầu kiểm tra lại một lần.`,
    });
  } catch (err) {
    console.error("Launch profile check campaign error:", err);
    return NextResponse.json(
      { error: "Không thể bật đợt kiểm tra mới lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
