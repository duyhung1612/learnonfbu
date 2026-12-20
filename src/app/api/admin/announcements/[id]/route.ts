import { NextResponse } from "next/server";
import {
  AnnouncementDisplayMode,
  AnnouncementFrequency,
  AnnouncementPriority,
  AnnouncementTargetType,
} from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { isSafeDisplayPageUrl } from "@/lib/url-safety";
import { getAdminAnnouncementsWithStats } from "@/lib/announcements-server";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const patchAnnouncementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Tiêu đề thông báo phải có ít nhất 2 ký tự.")
    .max(160, "Tiêu đề tối đa 160 ký tự.")
    .optional(),
  content: z
    .string()
    .trim()
    .min(3, "Nội dung thông báo phải có ít nhất 3 ký tự.")
    .max(3000, "Nội dung tối đa 3.000 ký tự.")
    .optional(),
  ctaLabel: z
    .string()
    .trim()
    .max(80, "Nhãn nút bấm tối đa 80 ký tự.")
    .optional()
    .nullable(),
  ctaUrl: z
    .string()
    .trim()
    .max(400, "Đường link tối đa 400 ký tự.")
    .optional()
    .nullable(),
  priority: z.nativeEnum(AnnouncementPriority).optional(),
  targetType: z.nativeEnum(AnnouncementTargetType).optional(),
  targetClassId: z.string().trim().max(100).optional().nullable(),
  targetSubject: z.string().trim().max(120).optional().nullable(),
  displayMode: z.nativeEnum(AnnouncementDisplayMode).optional(),
  frequency: z.nativeEnum(AnnouncementFrequency).optional(),
  requireAck: z.boolean().optional(),
  isPinned: z.boolean().optional(),
  isActive: z.boolean().optional(),
  showImmediately: z.boolean().optional(),
  startsAt: z.string().trim().optional().nullable(),
  endsAt: z.string().trim().optional().nullable(),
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
  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy thông báo." },
      { status: 404 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = patchAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const nextCtaLabel =
    d.ctaLabel !== undefined ? d.ctaLabel?.trim() || null : existing.ctaLabel;
  const nextCtaUrl =
    d.ctaUrl !== undefined ? d.ctaUrl?.trim() || null : existing.ctaUrl;

  if (nextCtaUrl && !isSafeDisplayPageUrl(nextCtaUrl)) {
    return NextResponse.json(
      {
        error:
          "Đường link nút bấm không hợp lệ. Chỉ chấp nhận đường dẫn nội bộ (vd: /student) hoặc link https:// hợp lệ.",
      },
      { status: 400 }
    );
  }
  if (nextCtaLabel && !nextCtaUrl) {
    return NextResponse.json(
      { error: "Bạn đã nhập nhãn nút bấm, vui lòng điền thêm đường link." },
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
      { error: "Thời gian bắt đầu hoặc kết thúc không hợp lệ." },
      { status: 400 }
    );
  }
  if (startRes.value && endRes.value && endRes.value <= startRes.value) {
    return NextResponse.json(
      { error: "Thời gian kết thúc phải sau thời gian bắt đầu." },
      { status: 400 }
    );
  }

  const nextTargetType = d.targetType ?? existing.targetType;
  let nextTargetClassId =
    d.targetClassId !== undefined ? d.targetClassId?.trim() || null : existing.targetClassId;
  let nextTargetSubject =
    d.targetSubject !== undefined ? d.targetSubject?.trim() || null : existing.targetSubject;

  if (nextTargetType === "CLASS") {
    if (!nextTargetClassId) {
      return NextResponse.json(
        { error: "Vui lòng chọn lớp nhận thông báo." },
        { status: 400 }
      );
    }
    const clsExists = await prisma.class.findUnique({
      where: { id: nextTargetClassId },
      select: { id: true },
    });
    if (!clsExists) {
      return NextResponse.json(
        { error: "Lớp học đã chọn không tồn tại." },
        { status: 404 }
      );
    }
    nextTargetSubject = null;
  } else if (nextTargetType === "SUBJECT") {
    if (!nextTargetSubject) {
      return NextResponse.json(
        { error: "Vui lòng chọn hoặc nhập học phần nhận thông báo." },
        { status: 400 }
      );
    }
    nextTargetClassId = null;
  } else {
    nextTargetClassId = null;
    nextTargetSubject = null;
  }

  const contentChanged =
    (d.title !== undefined && d.title !== existing.title) ||
    (d.content !== undefined && d.content !== existing.content) ||
    nextCtaLabel !== existing.ctaLabel ||
    nextCtaUrl !== existing.ctaUrl;

  await prisma.announcement.update({
    where: { id },
    data: {
      ...(d.title !== undefined ? { title: d.title } : {}),
      ...(d.content !== undefined ? { content: d.content } : {}),
      ctaLabel: nextCtaLabel,
      ctaUrl: nextCtaUrl,
      ...(d.priority !== undefined ? { priority: d.priority } : {}),
      targetType: nextTargetType,
      targetClassId: nextTargetClassId,
      targetSubject: nextTargetSubject,
      ...(d.displayMode !== undefined ? { displayMode: d.displayMode } : {}),
      ...(d.frequency !== undefined ? { frequency: d.frequency } : {}),
      ...(d.requireAck !== undefined ? { requireAck: d.requireAck } : {}),
      ...(d.isPinned !== undefined ? { isPinned: d.isPinned } : {}),
      ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      ...(d.showImmediately !== undefined
        ? { showImmediately: d.showImmediately }
        : {}),
      startsAt: startRes.value,
      endsAt: endRes.value,
      ...(contentChanged ? { contentVersion: { increment: 1 } } : {}),
    },
  });

  revalidateCacheTagsNow(CACHE_TAGS.announcements);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_UPDATE_ANNOUNCEMENT",
    detail: `Cập nhật thông báo "${d.title ?? existing.title}"${
      contentChanged ? " (nội dung mới)" : ""
    }${
      d.isPinned !== undefined ? (d.isPinned ? " · Ghim" : " · Bỏ ghim") : ""
    }${
      d.isActive !== undefined ? (d.isActive ? " · Hiện" : " · Ẩn") : ""
    }`,
    ...extractClientIpInfo(request),
  });

  const all = await getAdminAnnouncementsWithStats();
  const row = all.find((a) => a.id === id) ?? null;

  return NextResponse.json({
    ok: true,
    announcement: row,
    message: "Đã cập nhật thông báo thành công!",
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const existing = await prisma.announcement.findUnique({
    where: { id },
    select: { id: true, title: true },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy thông báo." },
      { status: 404 }
    );
  }

  await prisma.announcement.delete({ where: { id } });
  revalidateCacheTagsNow(CACHE_TAGS.announcements);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_DELETE_ANNOUNCEMENT",
    detail: `Xóa thông báo "${existing.title}"`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    message: "Đã xóa thông báo.",
  });
}
