import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getAppSettings } from "@/lib/app-settings";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import {
  normalizeStoredSloganAudience,
  sanitizeSloganText,
} from "@/lib/slogans";
import { getAllSloganTemplatesForAdmin } from "@/lib/slogans-server";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const createSloganSchema = z.object({
  text: z
    .string()
    .trim()
    .min(3, "Câu slogan phải có ít nhất 3 ký tự.")
    .max(220, "Câu slogan tối đa 220 ký tự."),
  audience: z.enum(["STUDENT", "TEACHER"]),
  isActive: z.boolean().default(true),
});

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const [slogans, settings] = await Promise.all([
    getAllSloganTemplatesForAdmin(),
    getAppSettings(),
  ]);

  return NextResponse.json(
    {
      slogans,
      sloganEnabled: settings.sloganEnabled,
      sloganSpeedSeconds: settings.sloganSpeedSeconds,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = createSloganSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Câu slogan không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const cleanedText = sanitizeSloganText(d.text);
  if (!cleanedText) {
    return NextResponse.json(
      {
        error:
          "Câu slogan không được chứa địa chỉ email hoặc số điện thoại để bảo vệ quyền riêng tư.",
      },
      { status: 400 }
    );
  }

  const maxSortAgg = await prisma.sloganTemplate.aggregate({
    where: { audience: d.audience },
    _max: { sortOrder: true },
  });
  const nextSortOrder = (maxSortAgg._max.sortOrder ?? 0) + 1;

  const created = await prisma.sloganTemplate.create({
    data: {
      text: cleanedText,
      category: "WELCOME",
      audience: d.audience,
      eventLabel: null,
      startsAt: null,
      endsAt: null,
      isActive: d.isActive,
      sortOrder: nextSortOrder,
    },
    select: {
      id: true,
      text: true,
      audience: true,
      isActive: true,
      sortOrder: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  revalidateCacheTagsNow(CACHE_TAGS.slogans);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_CREATE_SLOGAN",
    detail: `Thêm slogan ${
      d.audience === "TEACHER" ? "giảng viên" : "sinh viên"
    }: ${cleanedText.slice(0, 80)}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json(
    {
      ok: true,
      slogan: {
        id: created.id,
        text: created.text,
        audience: normalizeStoredSloganAudience(created.audience),
        isActive: created.isActive,
        sortOrder: created.sortOrder,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
      message: "Đã thêm câu slogan!",
    },
    { status: 201 }
  );
}
