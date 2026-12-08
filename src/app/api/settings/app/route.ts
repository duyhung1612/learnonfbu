import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getAppSettings } from "@/lib/app-settings";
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
  freeTeacherMaxUploadsPerDay: z.number().int().min(1).max(100).optional(),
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
      ...(d.freeTeacherMaxUploadsPerDay !== undefined
        ? { freeTeacherMaxUploadsPerDay: d.freeTeacherMaxUploadsPerDay }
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
      freeTeacherMaxUploadsPerDay:
        d.freeTeacherMaxUploadsPerDay ?? cur.freeTeacherMaxUploadsPerDay,
    },
  });

  revalidateTag("app-settings", { expire: 0 });
  revalidateTag("home-public", { expire: 0 });
  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "UPDATE_APP_SETTINGS",
    detail: `Cập nhật cấu hình hệ thống (Premium: ${
      updated.premiumEnabled ? "Bật" : "Tắt"
    }, Top 3: +${updated.top1BonusPoints}/+${updated.top2BonusPoints}/+${updated.top3BonusPoints})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ settings: updated });
}
