import { NextResponse } from "next/server";
import { SloganAudience, SloganCategory } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { sanitizeSloganText } from "@/lib/slogans";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const patchSloganSchema = z.object({
  text: z
    .string()
    .trim()
    .min(5, "Mẫu câu slogan phải có ít nhất 5 ký tự.")
    .max(220, "Mẫu câu slogan tối đa 220 ký tự.")
    .optional(),
  category: z.nativeEnum(SloganCategory).optional(),
  audience: z.nativeEnum(SloganAudience).optional(),
  eventLabel: z.string().trim().max(80).optional().nullable(),
  startsAt: z.string().trim().optional().nullable(),
  endsAt: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.sloganTemplate.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy mẫu slogan." },
      { status: 404 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSloganSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.text !== undefined && !sanitizeSloganText(d.text)) {
    return NextResponse.json(
      {
        error:
          "Mẫu slogan không được chứa địa chỉ email hoặc số điện thoại để bảo vệ quyền riêng tư.",
      },
      { status: 400 }
    );
  }

  const startRes =
    d.startsAt !== undefined
      ? parseOptionalDate(d.startsAt)
      : { ok: true, value: existing.startsAt };
  const endRes =
    d.endsAt !== undefined
      ? parseOptionalDate(d.endsAt)
      : { ok: true, value: existing.endsAt };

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

  const updated = await prisma.sloganTemplate.update({
    where: { id },
    data: {
      ...(d.text !== undefined ? { text: d.text } : {}),
      ...(d.category !== undefined ? { category: d.category } : {}),
      ...(d.audience !== undefined ? { audience: d.audience } : {}),
      ...(d.eventLabel !== undefined
        ? { eventLabel: d.eventLabel?.trim() || null }
        : {}),
      startsAt: startRes.value,
      endsAt: endRes.value,
      ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
    },
  });

  revalidateCacheTagsNow(CACHE_TAGS.slogans);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_UPDATE_SLOGAN",
    detail: `Cập nhật mẫu slogan "${updated.text.slice(0, 70)}"`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    slogan: {
      ...updated,
      startsAt: updated.startsAt ? updated.startsAt.toISOString() : null,
      endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
    message: "Đã cập nhật mẫu slogan thành công!",
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.sloganTemplate.findUnique({
    where: { id },
    select: { id: true, text: true },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy mẫu slogan." },
      { status: 404 }
    );
  }

  await prisma.sloganTemplate.delete({ where: { id } });
  revalidateCacheTagsNow(CACHE_TAGS.slogans);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_DELETE_SLOGAN",
    detail: `Xóa mẫu slogan "${existing.text.slice(0, 70)}"`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    message: "Đã xóa mẫu slogan.",
  });
}
