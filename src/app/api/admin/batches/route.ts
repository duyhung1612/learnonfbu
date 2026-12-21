import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { DEFAULT_BATCH_PRICING, getActiveSaleBatch } from "@/lib/batch-queries";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { formatVietnamDateTime, VIETNAM_TIMEZONE } from "@/lib/vn-time";

const createBatchSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Mã đợt tối thiểu 2 ký tự.")
    .max(30, "Mã đợt tối đa 30 ký tự."),
  name: z
    .string()
    .trim()
    .min(2, "Tên đợt tối thiểu 2 ký tự.")
    .max(120, "Tên đợt tối đa 120 ký tự."),
  startsAt: z.string().optional(),
  endsAt: z.string().min(1, "Vui lòng chọn thời gian hết hạn đợt."),
  singleModulePrice: z.coerce
    .number()
    .int()
    .min(1000)
    .max(5_000_000)
    .optional()
    .default(DEFAULT_BATCH_PRICING.singleModulePrice),
  bundle2ModulesPrice: z.coerce
    .number()
    .int()
    .min(1000)
    .max(5_000_000)
    .optional()
    .default(DEFAULT_BATCH_PRICING.bundle2ModulesPrice),
  extraAttemptsPrice: z.coerce
    .number()
    .int()
    .min(1000)
    .max(5_000_000)
    .optional()
    .default(DEFAULT_BATCH_PRICING.extraAttemptsPrice),
  extraAttemptsCount: z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .optional()
    .default(DEFAULT_BATCH_PRICING.extraAttemptsCount),
  isActive: z.boolean().optional().default(true),
});

const patchBatchSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120).optional(),
  endsAt: z.string().optional(),
  singleModulePrice: z.coerce.number().int().min(1000).max(5_000_000).optional(),
  bundle2ModulesPrice: z.coerce.number().int().min(1000).max(5_000_000).optional(),
  extraAttemptsPrice: z.coerce.number().int().min(1000).max(5_000_000).optional(),
  extraAttemptsCount: z.coerce.number().int().min(1).max(20).optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  await getActiveSaleBatch();

  const batches = await prisma.saleBatch.findMany({
    orderBy: [{ isActive: "desc" }, { endsAt: "desc" }],
    include: {
      _count: {
        select: {
          enrollments: {
            where: {
              student: { role: "STUDENT", isTestAccount: false },
            },
          },
          materialOrders: { where: { status: "CONFIRMED" } },
        },
      },
    },
  });

  const now = new Date();
  return NextResponse.json({
    batches: batches.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      singleModulePrice: b.singleModulePrice,
      bundle2ModulesPrice: b.bundle2ModulesPrice,
      extraAttemptsPrice: b.extraAttemptsPrice,
      extraAttemptsCount: b.extraAttemptsCount,
      isActive: b.isActive,
      isExpired: b.endsAt <= now,
      purgedAt: b.purgedAt?.toISOString() ?? null,
      purgedCount: b.purgedCount,
      studentEnrollmentsCount: b._count.enrollments,
      confirmedOrdersCount: b._count.materialOrders,
    })),
  });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = createBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu đợt bán không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const startsAt = d.startsAt ? new Date(d.startsAt) : new Date();
  const endsAt = new Date(d.endsAt);
  if (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    return NextResponse.json(
      { error: "Thời gian hết hạn phải sau thời gian bắt đầu đợt." },
      { status: 400 }
    );
  }

  const normalizedCode = d.code.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (normalizedCode.length < 2) {
    return NextResponse.json(
      { error: "Mã đợt chỉ chứa chữ in hoa, số, '-' hoặc '_'." },
      { status: 400 }
    );
  }

  const dup = await prisma.saleBatch.findUnique({
    where: { code: normalizedCode },
    select: { id: true },
  });
  if (dup) {
    return NextResponse.json(
      { error: `Mã đợt "${normalizedCode}" đã tồn tại.` },
      { status: 409 }
    );
  }

  const created = await prisma.saleBatch.create({
    data: {
      code: normalizedCode,
      name: d.name,
      startsAt,
      endsAt,
      singleModulePrice: d.singleModulePrice,
      bundle2ModulesPrice: d.bundle2ModulesPrice,
      extraAttemptsPrice: d.extraAttemptsPrice,
      extraAttemptsCount: d.extraAttemptsCount,
      isActive: d.isActive,
    },
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.saleBatches,
    CACHE_TAGS.homePublic,
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses
  );

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_CREATE_BATCH",
    detail: `Tạo đợt bán ${created.code} (${created.name}), hết hạn ${formatVietnamDateTime(
      created.endsAt
    )} (Giờ VN)`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ batch: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = patchBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật đợt không hợp lệ." },
      { status: 400 }
    );
  }

  const existing = await prisma.saleBatch.findUnique({
    where: { id: parsed.data.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy đợt bán." }, { status: 404 });
  }

  const nextEndsAt = parsed.data.endsAt
    ? new Date(parsed.data.endsAt)
    : existing.endsAt;
  if (Number.isNaN(nextEndsAt.getTime())) {
    return NextResponse.json({ error: "Ngày hết hạn không hợp lệ." }, { status: 400 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.saleBatch.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.endsAt ? { endsAt: nextEndsAt } : {}),
        ...(parsed.data.singleModulePrice !== undefined
          ? { singleModulePrice: parsed.data.singleModulePrice }
          : {}),
        ...(parsed.data.bundle2ModulesPrice !== undefined
          ? { bundle2ModulesPrice: parsed.data.bundle2ModulesPrice }
          : {}),
        ...(parsed.data.extraAttemptsPrice !== undefined
          ? { extraAttemptsPrice: parsed.data.extraAttemptsPrice }
          : {}),
        ...(parsed.data.extraAttemptsCount !== undefined
          ? { extraAttemptsCount: parsed.data.extraAttemptsCount }
          : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      },
    });

    if (parsed.data.endsAt) {
      await tx.classEnrollment.updateMany({
        where: { batchId: existing.id },
        data: { expiresAt: nextEndsAt },
      });
    }

    return row;
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.saleBatches,
    CACHE_TAGS.homePublic,
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses
  );

  if (parsed.data.endsAt) {
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ADMIN_UPDATE_BATCH",
      detail: `Cập nhật đợt ${updated.code}: hạn cuối ${updated.endsAt.toLocaleString(
        "vi-VN",
        { timeZone: VIETNAM_TIMEZONE }
      )} (Giờ VN)`,
      ...extractClientIpInfo(request),
    });
  }

  return NextResponse.json({ batch: updated });
}
