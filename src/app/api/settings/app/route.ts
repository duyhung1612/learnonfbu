import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow, type CacheTagName } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getAppSettings } from "@/lib/app-settings";
import { isSafeExternalHttpUrl } from "@/lib/url-safety";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const updateSettingsSchema = z.object({
  top1BonusPoints: z.number().min(0).max(20).optional(),
  top2BonusPoints: z.number().min(0).max(20).optional(),
  top3BonusPoints: z.number().min(0).max(20).optional(),
  teacherNote: z.string().trim().max(2000).optional(),
  premiumEnabled: z.boolean().optional(),
  christmasThemeEnabled: z.boolean().optional(),
  colorThemeEnabled: z.boolean().optional(),
  freeStudentMaxScore: z.number().min(1).max(10).optional(),
  freeStudentDailyMaxAttempts: z.number().int().min(1).max(100).optional(),
  premiumStudentDailyMaxAttempts: z.number().int().min(1).max(200).optional(),
  freeTeacherMaxUploadsPerDay: z.number().int().min(1).max(100).optional(),
  supportEnabled: z.boolean().optional(),
  supportDisplayName: z.string().trim().min(2).max(80).optional(),
  supportMessengerUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !v || isSafeExternalHttpUrl(v), {
      message: "Link Messenger/Facebook phải là URL https:// hợp lệ.",
    })
    .optional(),
  supportZaloPhone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => !v || v.replace(/[^\d]/g, "").length >= 8, {
      message: "Số Zalo phải gồm ít nhất 8 chữ số.",
    })
    .optional(),
  supportBankInfo: z.string().trim().max(1000).optional(),
  googleFormAutoCreateEnabled: z.boolean().optional(),
  profileCheckEnabled: z.boolean().optional(),
  sloganEnabled: z.boolean().optional(),
  sloganSpeedSeconds: z.number().int().min(12).max(90).optional(),
});

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;
  const settings = await getAppSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Cấu hình không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const adminOnlyChanged =
    d.supportEnabled !== undefined ||
    d.supportDisplayName !== undefined ||
    d.supportMessengerUrl !== undefined ||
    d.supportZaloPhone !== undefined ||
    d.supportBankInfo !== undefined ||
    d.premiumEnabled !== undefined ||
    d.freeStudentDailyMaxAttempts !== undefined ||
    d.premiumStudentDailyMaxAttempts !== undefined ||
    d.christmasThemeEnabled !== undefined ||
    d.colorThemeEnabled !== undefined ||
    d.freeStudentMaxScore !== undefined ||
    d.freeStudentDailyMaxAttempts !== undefined ||
    d.premiumStudentDailyMaxAttempts !== undefined ||
    d.freeTeacherMaxUploadsPerDay !== undefined ||
    d.googleFormAutoCreateEnabled !== undefined ||
    d.profileCheckEnabled !== undefined ||
    d.sloganEnabled !== undefined ||
    d.sloganSpeedSeconds !== undefined;
  if (guard.user.role !== "ADMIN" && adminOnlyChanged) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới được chỉnh cấu hình hệ thống & CSKH." },
      { status: 403 }
    );
  }

  const cur = await getAppSettings();
  const updated = await prisma.appSetting.upsert({
    where: { id: "default" },
    update: {
      ...(d.top1BonusPoints !== undefined ? { top1BonusPoints: d.top1BonusPoints } : {}),
      ...(d.top2BonusPoints !== undefined ? { top2BonusPoints: d.top2BonusPoints } : {}),
      ...(d.top3BonusPoints !== undefined ? { top3BonusPoints: d.top3BonusPoints } : {}),
      ...(d.teacherNote !== undefined ? { teacherNote: d.teacherNote } : {}),
      ...(d.premiumEnabled !== undefined ? { premiumEnabled: d.premiumEnabled } : {}),
      ...(d.christmasThemeEnabled !== undefined
        ? { christmasThemeEnabled: d.christmasThemeEnabled }
        : {}),
      ...(d.colorThemeEnabled !== undefined
        ? { colorThemeEnabled: d.colorThemeEnabled }
        : {}),
      ...(d.freeStudentMaxScore !== undefined
        ? { freeStudentMaxScore: d.freeStudentMaxScore }
        : {}),
      ...(d.freeStudentDailyMaxAttempts !== undefined
        ? { freeStudentDailyMaxAttempts: d.freeStudentDailyMaxAttempts }
        : {}),
      ...(d.premiumStudentDailyMaxAttempts !== undefined
        ? { premiumStudentDailyMaxAttempts: d.premiumStudentDailyMaxAttempts }
        : {}),
      ...(d.freeTeacherMaxUploadsPerDay !== undefined
        ? { freeTeacherMaxUploadsPerDay: d.freeTeacherMaxUploadsPerDay }
        : {}),
      ...(d.supportEnabled !== undefined
        ? { supportEnabled: d.supportEnabled }
        : {}),
      ...(d.supportDisplayName !== undefined
        ? { supportDisplayName: d.supportDisplayName }
        : {}),
      ...(d.supportMessengerUrl !== undefined
        ? { supportMessengerUrl: d.supportMessengerUrl }
        : {}),
      ...(d.supportZaloPhone !== undefined
        ? { supportZaloPhone: d.supportZaloPhone.replace(/[^\d]/g, "") }
        : {}),
      ...(d.supportBankInfo !== undefined
        ? { supportBankInfo: d.supportBankInfo || null }
        : {}),
      ...(d.profileCheckEnabled !== undefined
        ? { profileCheckEnabled: d.profileCheckEnabled }
        : {}),
      ...(d.sloganEnabled !== undefined
        ? { sloganEnabled: d.sloganEnabled }
        : {}),
      ...(d.sloganSpeedSeconds !== undefined
        ? { sloganSpeedSeconds: d.sloganSpeedSeconds }
        : {}),
      ...(d.googleFormAutoCreateEnabled !== undefined
        ? d.googleFormAutoCreateEnabled
          ? {
              googleFormAutoCreateEnabled: true,
              googleFormAutoPausedAt: null,
              googleFormAutoPauseReason: null,
            }
          : {
              googleFormAutoCreateEnabled: false,
              googleFormAutoPausedAt: new Date(),
              googleFormAutoPauseReason: "Quản trị viên tạm dừng thủ công",
            }
        : {}),
    },
    create: {
      id: "default",
      top1BonusPoints: d.top1BonusPoints ?? cur.top1BonusPoints,
      top2BonusPoints: d.top2BonusPoints ?? cur.top2BonusPoints,
      top3BonusPoints: d.top3BonusPoints ?? cur.top3BonusPoints,
      teacherNote: d.teacherNote ?? cur.teacherNote,
      premiumEnabled: d.premiumEnabled ?? cur.premiumEnabled,
      christmasThemeEnabled:
        d.christmasThemeEnabled ?? cur.christmasThemeEnabled,
      colorThemeEnabled: d.colorThemeEnabled ?? cur.colorThemeEnabled,
      freeStudentMaxScore: d.freeStudentMaxScore ?? cur.freeStudentMaxScore,
      freeStudentDailyMaxAttempts:
        d.freeStudentDailyMaxAttempts ?? cur.freeStudentDailyMaxAttempts,
      premiumStudentDailyMaxAttempts:
        d.premiumStudentDailyMaxAttempts ?? cur.premiumStudentDailyMaxAttempts,
      freeTeacherMaxUploadsPerDay:
        d.freeTeacherMaxUploadsPerDay ?? cur.freeTeacherMaxUploadsPerDay,
      supportEnabled: d.supportEnabled ?? cur.supportEnabled,
      supportDisplayName: d.supportDisplayName ?? cur.supportDisplayName,
      supportMessengerUrl: d.supportMessengerUrl ?? cur.supportMessengerUrl,
      supportZaloPhone:
        (d.supportZaloPhone ?? cur.supportZaloPhone).replace(/[^\d]/g, ""),
      supportBankInfo: d.supportBankInfo ?? (cur.supportBankInfo || null),
      profileCheckEnabled: d.profileCheckEnabled ?? cur.profileCheckEnabled,
      profileCheckVersion: cur.profileCheckVersion,
      sloganEnabled: d.sloganEnabled ?? cur.sloganEnabled,
      sloganSpeedSeconds: d.sloganSpeedSeconds ?? cur.sloganSpeedSeconds,
      googleFormAutoCreateEnabled:
        d.googleFormAutoCreateEnabled ?? cur.googleFormAutoCreateEnabled,
      googleFormAutoPausedAt:
        d.googleFormAutoCreateEnabled === false ? new Date() : null,
      googleFormAutoPauseReason:
        d.googleFormAutoCreateEnabled === false
          ? "Quản trị viên tạm dừng thủ công"
          : null,
    },
  });

  const tagsToInvalidate: CacheTagName[] = [CACHE_TAGS.appSettings];
  const homeChanged =
    d.premiumEnabled !== undefined ||
    d.freeStudentDailyMaxAttempts !== undefined ||
    d.premiumStudentDailyMaxAttempts !== undefined ||
    d.christmasThemeEnabled !== undefined ||
    d.colorThemeEnabled !== undefined ||
    d.supportEnabled !== undefined ||
    d.supportDisplayName !== undefined ||
    d.supportMessengerUrl !== undefined ||
    d.supportZaloPhone !== undefined ||
    d.supportBankInfo !== undefined;
  if (homeChanged) {
    tagsToInvalidate.push(CACHE_TAGS.homePublic);
  }
  const leaderboardChanged =
    d.top1BonusPoints !== undefined ||
    d.top2BonusPoints !== undefined ||
    d.top3BonusPoints !== undefined ||
    d.premiumEnabled !== undefined;
  if (leaderboardChanged) {
    tagsToInvalidate.push(CACHE_TAGS.leaderboard);
  }
  if (d.sloganEnabled !== undefined || d.sloganSpeedSeconds !== undefined) {
    tagsToInvalidate.push(CACHE_TAGS.slogans);
  }
  revalidateCacheTagsNow(...tagsToInvalidate);
  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "UPDATE_APP_SETTINGS",
    detail: `Cập nhật cấu hình hệ thống (Premium: ${
      updated.premiumEnabled ? "Bật" : "Tắt"
    }, Lượt/ngày: Free ${updated.freeStudentDailyMaxAttempts} / Premium ${updated.premiumStudentDailyMaxAttempts} / GV tạo bài ${updated.freeTeacherMaxUploadsPerDay}, Top 3: +${updated.top1BonusPoints}/+${updated.top2BonusPoints}/+${updated.top3BonusPoints})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ settings: updated });
}
