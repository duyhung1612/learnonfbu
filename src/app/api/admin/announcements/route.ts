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
import {
  getAdminAnnouncementsWithStats,
  getAvailableAnnouncementSubjects,
} from "@/lib/announcements-server";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const createAnnouncementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Tiêu đề thông báo phải có ít nhất 2 ký tự.")
    .max(160, "Tiêu đề tối đa 160 ký tự."),
  content: z
    .string()
    .trim()
    .min(3, "Nội dung thông báo phải có ít nhất 3 ký tự.")
    .max(3000, "Nội dung tối đa 3.000 ký tự."),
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
  priority: z.nativeEnum(AnnouncementPriority).default("NORMAL"),
  targetType: z.nativeEnum(AnnouncementTargetType).default("ALL"),
  targetClassId: z.string().trim().max(100).optional().nullable(),
  targetSubject: z.string().trim().max(120).optional().nullable(),
  displayMode: z.nativeEnum(AnnouncementDisplayMode).default("BANNER"),
  frequency: z.nativeEnum(AnnouncementFrequency).default("ONCE"),
  requireAck: z.boolean().default(false),
  isPinned: z.boolean().default(false),
  isActive: z.boolean().default(true),
  showImmediately: z.boolean().default(false),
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

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const [announcements, classes, subjects] = await Promise.all([
    getAdminAnnouncementsWithStats(),
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, moduleGroup: true },
    }),
    getAvailableAnnouncementSubjects(),
  ]);

  return NextResponse.json(
    { announcements, classes, subjects },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = createAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu thông báo không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const cleanCtaLabel = d.ctaLabel?.trim() || null;
  const cleanCtaUrl = d.ctaUrl?.trim() || null;
  if (cleanCtaUrl && !isSafeDisplayPageUrl(cleanCtaUrl)) {
    return NextResponse.json(
      {
        error:
          "Đường link nút bấm không hợp lệ. Chỉ chấp nhận đường dẫn nội bộ (vd: /student) hoặc link https:// hợp lệ.",
      },
      { status: 400 }
    );
  }
  if (cleanCtaLabel && !cleanCtaUrl) {
    return NextResponse.json(
      { error: "Bạn đã nhập nhãn nút bấm, vui lòng điền thêm đường link." },
      { status: 400 }
    );
  }

  const startRes = parseOptionalDate(d.startsAt);
  const endRes = parseOptionalDate(d.endsAt);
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

  let targetClassId: string | null = null;
  let targetSubject: string | null = null;
  if (d.targetType === "CLASS") {
    targetClassId = d.targetClassId?.trim() || null;
    if (!targetClassId) {
      return NextResponse.json(
        { error: "Vui lòng chọn lớp nhận thông báo." },
        { status: 400 }
      );
    }
    const clsExists = await prisma.class.findUnique({
      where: { id: targetClassId },
      select: { id: true },
    });
    if (!clsExists) {
      return NextResponse.json(
        { error: "Lớp học đã chọn không tồn tại." },
        { status: 404 }
      );
    }
  } else if (d.targetType === "SUBJECT") {
    targetSubject = d.targetSubject?.trim() || null;
    if (!targetSubject) {
      return NextResponse.json(
        { error: "Vui lòng chọn hoặc nhập tên học phần nhận thông báo." },
        { status: 400 }
      );
    }
  }

  const created = await prisma.announcement.create({
    data: {
      title: d.title,
      content: d.content,
      ctaLabel: cleanCtaLabel,
      ctaUrl: cleanCtaUrl,
      priority: d.priority,
      targetType: d.targetType,
      targetClassId,
      targetSubject,
      displayMode: d.displayMode,
      frequency: d.frequency,
      requireAck: d.requireAck,
      isPinned: d.isPinned,
      isActive: d.isActive,
      showImmediately: d.showImmediately || d.priority === "URGENT",
      startsAt: startRes.value,
      endsAt: endRes.value,
      contentVersion: 1,
      createdById: guard.user.id,
    },
    select: { id: true, title: true },
  });

  revalidateCacheTagsNow(CACHE_TAGS.announcements);

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_CREATE_ANNOUNCEMENT",
    detail: `Tạo thông báo "${created.title}" (${d.targetType}, ${d.displayMode})`,
    ...extractClientIpInfo(request),
  });

  const all = await getAdminAnnouncementsWithStats();
  const row = all.find((a) => a.id === created.id) ?? null;

  return NextResponse.json(
    { ok: true, announcement: row, message: "Đã đăng thông báo thành công!" },
    { status: 201 }
  );
}
