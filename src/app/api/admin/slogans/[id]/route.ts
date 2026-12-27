import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import {
  normalizeStoredSloganAudience,
  sanitizeSloganText,
} from "@/lib/slogans";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const patchSloganSchema = z.object({
  text: z
    .string()
    .trim()
    .min(3, "Câu slogan phải có ít nhất 3 ký tự.")
    .max(220, "Câu slogan tối đa 220 ký tự.")
    .optional(),
  audience: z.enum(["STUDENT", "TEACHER"]).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.sloganTemplate.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy câu slogan." },
      { status: 404 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSloganSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const d = parsed.data;
  let cleanedText: string | undefined;
  if (d.text !== undefined) {
    const sanitized = sanitizeSloganText(d.text);
    if (!sanitized) {
      return NextResponse.json(
        {
          error:
            "Câu slogan không được chứa địa chỉ email hoặc số điện thoại để bảo vệ quyền riêng tư.",
        },
        { status: 400 }
      );
    }
    cleanedText = sanitized;
  }

  const updated = await prisma.sloganTemplate.update({
    where: { id },
    data: {
      ...(cleanedText !== undefined ? { text: cleanedText } : {}),
      ...(d.audience !== undefined ? { audience: d.audience } : {}),
      category: "WELCOME",
      eventLabel: null,
      startsAt: null,
      endsAt: null,
      ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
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
    action: "ADMIN_UPDATE_SLOGAN",
    detail: `Cập nhật câu slogan "${updated.text.slice(0, 70)}"`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    slogan: {
      id: updated.id,
      text: updated.text,
      audience: normalizeStoredSloganAudience(updated.audience),
      isActive: updated.isActive,
      sortOrder: updated.sortOrder,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
    message: "Đã cập nhật câu slogan!",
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
      { error: "Không tìm thấy câu slogan." },
      { status: 404 }
    );
  }

  await prisma.sloganTemplate.delete({ where: { id } });
  revalidateCacheTagsNow(CACHE_TAGS.slogans);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_DELETE_SLOGAN",
    detail: `Xóa câu slogan "${existing.text.slice(0, 70)}"`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    message: "Đã xóa câu slogan.",
  });
}
