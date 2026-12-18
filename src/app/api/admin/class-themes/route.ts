import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import {
  DEFAULT_CLASS_CARD_THEME,
  sanitizeClassCardThemeConfig,
  type ClassCardThemeConfig,
} from "@/lib/class-card-theme";

export const dynamic = "force-dynamic";

const saveThemeBodySchema = z.object({
  scope: z.enum(["global", "class"]),
  classId: z.string().trim().min(1).optional(),
  config: z.unknown().nullable().optional(),
});

const actionThemeBodySchema = z.object({
  action: z.enum(["copy", "reset"]),
  sourceScope: z.enum(["global", "class"]).optional(),
  sourceClassId: z.string().trim().min(1).optional(),
  config: z.unknown().nullable().optional(),
  targetScope: z.enum(["global", "classes", "class"]).optional(),
  targetClassIds: z.array(z.string().trim().min(1)).optional(),
  copyToAllClasses: z.boolean().optional(),
  resetMode: z.enum(["default_normal", "inherit_global"]).optional(),
  classId: z.string().trim().min(1).optional(),
  scope: z.enum(["global", "class"]).optional(),
});

function validateThemeScheduleOrder(config: ClassCardThemeConfig): string | null {
  if (config.startAt && config.endAt) {
    const startMs = Date.parse(config.startAt);
    const endMs = Date.parse(config.endAt);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
      return "Thời điểm kết thúc phải sau thời điểm bắt đầu.";
    }
  }
  return null;
}

function toPrismaJsonNullable(
  cfg: ClassCardThemeConfig | null
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  if (!cfg) return Prisma.DbNull;
  return {
    ...cfg,
    updatedAt: new Date().toISOString(),
  } as unknown as Prisma.InputJsonValue;
}

function revalidateClassThemeTags() {
  revalidateTag("app-settings", { expire: 0 });
  revalidateTag("home-public", { expire: 0 });
  revalidateTag("classes", { expire: 0 });
}

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const [settingRow, classes] = await Promise.all([
    prisma.appSetting.findUnique({
      where: { id: "default" },
      select: { classCardThemeGlobal: true },
    }),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        isOpen: true,
        materialPurchaseEnabled: true,
        materialPrice: true,
        cardTheme: true,
        _count: {
          select: {
            examAssignments: {
              where: {
                exam: { deletedAt: null, status: { in: ["PUBLISHED", "CLOSED"] } },
              },
            },
            materials: { where: { isVisible: true } },
            enrollments: {
              where: {
                student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
              },
            },
          },
        },
      },
    }),
  ]);

  return NextResponse.json(
    {
      globalTheme: sanitizeClassCardThemeConfig(settingRow?.classCardThemeGlobal),
      classes: classes.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        isOpen: c.isOpen,
        materialPurchaseEnabled: c.materialPurchaseEnabled,
        materialPrice: c.materialPrice,
        cardTheme: sanitizeClassCardThemeConfig(c.cardTheme),
        examCount: c._count.examAssignments,
        materialCount: c._count.materials,
        studentCount: c._count.enrollments,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = saveThemeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cấu hình theme thẻ lớp không hợp lệ." },
      { status: 400 }
    );
  }

  const { scope, classId, config } = parsed.data;
  const sanitized =
    config === null || config === undefined
      ? null
      : sanitizeClassCardThemeConfig(config);

  if (config !== null && config !== undefined && !sanitized) {
    return NextResponse.json(
      { error: "Cấu hình theme thẻ lớp không đúng định dạng." },
      { status: 400 }
    );
  }

  if (sanitized) {
    const scheduleErr = validateThemeScheduleOrder(sanitized);
    if (scheduleErr) {
      return NextResponse.json({ error: scheduleErr }, { status: 400 });
    }
  }

  const jsonPayload = toPrismaJsonNullable(sanitized);

  if (scope === "global") {
    await prisma.appSetting.upsert({
      where: { id: "default" },
      update: { classCardThemeGlobal: jsonPayload },
      create: {
        id: "default",
        classCardThemeGlobal: jsonPayload,
      },
    });
    revalidateClassThemeTags();
    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "UPDATE_CLASS_CARD_THEME_GLOBAL",
      detail: sanitized
        ? `Cập nhật theme thẻ lớp toàn web (${sanitized.themeType})`
        : "Đặt lại theme thẻ lớp toàn web về mặc định",
      ...extractClientIpInfo(request),
    });
    return NextResponse.json({
      ok: true,
      scope: "global",
      config: sanitized
        ? { ...sanitized, updatedAt: new Date().toISOString() }
        : null,
    });
  }

  if (!classId) {
    return NextResponse.json(
      { error: "Vui lòng chọn lớp học cần áp dụng theme." },
      { status: 400 }
    );
  }

  const cls = await prisma.class.findUnique({
    where: { id: classId },
    select: { id: true, code: true },
  });
  if (!cls) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  await prisma.class.update({
    where: { id: classId },
    data: { cardTheme: jsonPayload },
  });

  revalidateClassThemeTags();
  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "UPDATE_CLASS_CARD_THEME",
    detail: sanitized
      ? `Đổi theme thẻ lớp ${cls.code} (${sanitized.themeType})`
      : `Xóa theme riêng của lớp ${cls.code} (theo toàn web / mặc định)`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    scope: "class",
    classId: cls.id,
    config: sanitized
      ? { ...sanitized, updatedAt: new Date().toISOString() }
      : null,
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = actionThemeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thao tác theme thẻ lớp không hợp lệ." },
      { status: 400 }
    );
  }

  const body = parsed.data;

  if (body.action === "reset") {
    const scope = body.scope || "global";
    if (scope === "global") {
      await prisma.appSetting.upsert({
        where: { id: "default" },
        update: { classCardThemeGlobal: Prisma.DbNull },
        create: { id: "default", classCardThemeGlobal: Prisma.DbNull },
      });
      revalidateClassThemeTags();
      await recordAccessLog({
        userId: guard.user.id,
        username: guard.user.username,
        action: "RESET_CLASS_CARD_THEME_GLOBAL",
        detail: "Đặt lại theme thẻ lớp toàn web về mặc định Theme thường",
        ...extractClientIpInfo(request),
      });
      return NextResponse.json({ ok: true, scope: "global", config: null });
    }

    if (!body.classId) {
      return NextResponse.json(
        { error: "Thiếu mã lớp để đặt lại theme." },
        { status: 400 }
      );
    }

    const cls = await prisma.class.findUnique({
      where: { id: body.classId },
      select: { id: true, code: true },
    });
    if (!cls) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }

    const nextCfg: ClassCardThemeConfig | null =
      body.resetMode === "default_normal"
        ? { ...DEFAULT_CLASS_CARD_THEME, updatedAt: new Date().toISOString() }
        : null;

    await prisma.class.update({
      where: { id: cls.id },
      data: { cardTheme: toPrismaJsonNullable(nextCfg) },
    });
    revalidateClassThemeTags();
    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "RESET_CLASS_CARD_THEME",
      detail:
        body.resetMode === "default_normal"
          ? `Đặt lại lớp ${cls.code} về Theme thường mặc định`
          : `Đưa lớp ${cls.code} về kế thừa Toàn web`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({ ok: true, scope: "class", classId: cls.id, config: nextCfg });
  }

  // Action = "copy"
  let sourceConfig = sanitizeClassCardThemeConfig(body.config);
  if (!sourceConfig && body.sourceScope === "global") {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: { classCardThemeGlobal: true },
    });
    sourceConfig = sanitizeClassCardThemeConfig(row?.classCardThemeGlobal);
  } else if (!sourceConfig && body.sourceScope === "class" && body.sourceClassId) {
    const srcCls = await prisma.class.findUnique({
      where: { id: body.sourceClassId },
      select: { cardTheme: true },
    });
    sourceConfig = sanitizeClassCardThemeConfig(srcCls?.cardTheme);
  }

  const effectiveCopy = sourceConfig ?? { ...DEFAULT_CLASS_CARD_THEME };
  const scheduleErr = validateThemeScheduleOrder(effectiveCopy);
  if (scheduleErr) {
    return NextResponse.json({ error: scheduleErr }, { status: 400 });
  }
  const stamped = {
    ...effectiveCopy,
    updatedAt: new Date().toISOString(),
  };

  if (body.targetScope === "global") {
    await prisma.appSetting.upsert({
      where: { id: "default" },
      update: { classCardThemeGlobal: stamped as unknown as Prisma.InputJsonValue },
      create: {
        id: "default",
        classCardThemeGlobal: stamped as unknown as Prisma.InputJsonValue,
      },
    });
    revalidateClassThemeTags();
    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "COPY_CLASS_CARD_THEME_TO_GLOBAL",
      detail: `Sao chép theme (${stamped.themeType}) áp dụng Toàn web`,
      ...extractClientIpInfo(request),
    });
    return NextResponse.json({ ok: true, targetScope: "global", config: stamped });
  }

  let affectedCount = 0;
  if (body.copyToAllClasses) {
    const res = await prisma.class.updateMany({
      data: { cardTheme: stamped as unknown as Prisma.InputJsonValue },
    });
    affectedCount = res.count;
  } else {
    const targetIds = Array.from(
      new Set([
        ...(body.targetClassIds ?? []),
        ...(body.classId ? [body.classId] : []),
      ])
    ).filter(Boolean);

    if (targetIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất một lớp đích để sao chép theme." },
        { status: 400 }
      );
    }

    const res = await prisma.class.updateMany({
      where: { id: { in: targetIds } },
      data: { cardTheme: stamped as unknown as Prisma.InputJsonValue },
    });
    affectedCount = res.count;
  }

  revalidateClassThemeTags();
  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "COPY_CLASS_CARD_THEME_TO_CLASSES",
    detail: `Sao chép theme (${stamped.themeType}) cho ${affectedCount} lớp`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    targetScope: "classes",
    affectedCount,
    config: stamped,
  });
}
