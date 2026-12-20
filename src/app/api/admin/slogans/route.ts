import { NextResponse } from "next/server";
import { SloganAudience, SloganCategory } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { getAppSettings } from "@/lib/app-settings";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { sanitizeSloganText } from "@/lib/slogans";
import { getAllSloganTemplatesForAdmin } from "@/lib/slogans-server";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const createSloganSchema = z.object({
  text: z
    .string()
    .trim()
    .min(5, "Mẫu câu slogan phải có ít nhất 5 ký tự.")
    .max(220, "Mẫu câu slogan tối đa 220 ký tự."),
  category: z.nativeEnum(SloganCategory).default("STUDY"),
  audience: z.nativeEnum(SloganAudience).default("STUDENT"),
  eventLabel: z.string().trim().max(80).optional().nullable(),
  startsAt: z.string().trim().optional().nullable(),
  endsAt: z.string().trim().optional().nullable(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(100),
});

function parseOptionalDate(raw: string | null | undefined): {
  ok: boolean;
  value: Date | null;
} {
  if (!raw || !raw.trim()) return { ok: true, value: null };
  const dt = new Date(raw.trim());
  if (Number.isNaN(dt.getTime())) return { ok: false, value: null };
  return { ok: true, value: dt };
}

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
      { error: parsed.error.issues[0]?.message || "Mẫu slogan không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (!sanitizeSloganText(d.text)) {
    return NextResponse.json(
      {
        error:
          "Mẫu slogan không được chứa địa chỉ email hoặc số điện thoại để bảo vệ quyền riêng tư.",
      },
      { status: 400 }
    );
  }

  const startRes = parseOptionalDate(d.startsAt);
  const endRes = parseOptionalDate(d.endsAt);
  if (!startRes.ok || !endRes.ok) {
    return NextResponse.json(
      { error: "Thời gian sự kiện không hợp lệ." },
      { status: 400 }
    );
  }
  if (startRes.value && endRes.value && endRes.value <= startRes.value) {
    return NextResponse.json(
      { error: "Thời gian kết thúc phải sau thời gian bắt đầu." },
      { status: 400 }
    );
  }

  const created = await prisma.sloganTemplate.create({
    data: {
      text: d.text,
      category: d.category,
      audience: d.audience,
      eventLabel: d.eventLabel?.trim() || null,
      startsAt: startRes.value,
      endsAt: endRes.value,
      isActive: d.isActive,
      sortOrder: d.sortOrder,
    },
  });

  revalidateCacheTagsNow(CACHE_TAGS.slogans);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_CREATE_SLOGAN",
    detail: `Thêm mẫu slogan (${d.category}/${d.audience}): ${d.text.slice(0, 80)}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json(
    {
      ok: true,
      slogan: {
        ...created,
        startsAt: created.startsAt ? created.startsAt.toISOString() : null,
        endsAt: created.endsAt ? created.endsAt.toISOString() : null,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
      message: "Đã thêm mẫu slogan thành công!",
    },
    { status: 201 }
  );
}
