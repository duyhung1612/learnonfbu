import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import {
  sanitizeLeaderboardThemeConfig,
  type LeaderboardThemeConfig,
} from "@/lib/leaderboard-theme";

export const dynamic = "force-dynamic";

const saveBodySchema = z.object({
  config: z.unknown().nullable().optional(),
});

const actionBodySchema = z.object({
  action: z.enum(["reset"]),
});

function validateScheduleOrder(config: LeaderboardThemeConfig): string | null {
  if (config.startAt && config.endAt) {
    const startMs = Date.parse(config.startAt);
    const endMs = Date.parse(config.endAt);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
      return "Thời điểm kết thúc phải sau thời điểm bắt đầu.";
    }
  }
  return null;
}

function revalidateLeaderboardThemeTags() {
  revalidateTag("app-settings", { expire: 0 });
  revalidateTag("leaderboard", { expire: 0 });
  revalidateTag("home-public", { expire: 0 });
}

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const row = await prisma.appSetting.findUnique({
    where: { id: "default" },
    select: { leaderboardTheme: true },
  });

  return NextResponse.json(
    {
      theme: sanitizeLeaderboardThemeConfig(row?.leaderboardTheme),
      serverNowIso: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = saveBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cấu hình theme Bảng Phong Thần không hợp lệ." },
      { status: 400 }
    );
  }

  const rawConfig = parsed.data.config;
  const sanitized =
    rawConfig === null || rawConfig === undefined
      ? null
      : sanitizeLeaderboardThemeConfig(rawConfig);

  if (rawConfig !== null && rawConfig !== undefined && !sanitized) {
    return NextResponse.json(
      { error: "Cấu hình theme Bảng Phong Thần không đúng định dạng." },
      { status: 400 }
    );
  }

  if (sanitized) {
    const scheduleErr = validateScheduleOrder(sanitized);
    if (scheduleErr) {
      return NextResponse.json({ error: scheduleErr }, { status: 400 });
    }
  }

  const jsonPayload: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput =
    sanitized
      ? ({
          ...sanitized,
          updatedAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull;

  await prisma.appSetting.upsert({
    where: { id: "default" },
    update: { leaderboardTheme: jsonPayload },
    create: {
      id: "default",
      leaderboardTheme: jsonPayload,
    },
  });

  revalidateLeaderboardThemeTags();
  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "UPDATE_LEADERBOARD_THEME",
    detail: sanitized
      ? `Cập nhật theme Bảng Phong Thần (${sanitized.themeType})`
      : "Đặt lại theme Bảng Phong Thần về mặc định",
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    config: sanitized
      ? { ...sanitized, updatedAt: new Date().toISOString() }
      : null,
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = actionBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thao tác theme Bảng Phong Thần không hợp lệ." },
      { status: 400 }
    );
  }

  await prisma.appSetting.upsert({
    where: { id: "default" },
    update: { leaderboardTheme: Prisma.DbNull },
    create: {
      id: "default",
      leaderboardTheme: Prisma.DbNull,
    },
  });

  revalidateLeaderboardThemeTags();
  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "RESET_LEADERBOARD_THEME",
    detail: "Đặt lại theme Bảng Phong Thần về mặc định",
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    config: null,
  });
}
