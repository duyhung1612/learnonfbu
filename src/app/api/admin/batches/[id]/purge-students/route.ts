import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { deleteUploadedStorageFile } from "@/lib/storage";

const purgeSchema = z.object({
  confirmPhrase: z.string().trim(),
  exportedConfirmed: z.boolean(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: batchId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = purgeSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Yêu cầu xác nhận xóa tài khoản đợt hết hạn không hợp lệ." },
      { status: 400 }
    );
  }

  if (!parsed.data.exportedConfirmed) {
    return NextResponse.json(
      {
        error:
          "Bắt buộc phải xuất file Excel danh sách sinh viên đợt này trước khi thực hiện xóa.",
      },
      { status: 400 }
    );
  }

  if (parsed.data.confirmPhrase.toUpperCase() !== "XOA DOT HET HAN") {
    return NextResponse.json(
      {
        error:
          'Vui lòng nhập chính xác cụm từ xác nhận "XOA DOT HET HAN" (xác nhận lần 2).',
      },
      { status: 400 }
    );
  }

  const batch = await prisma.saleBatch.findUnique({
    where: { id: batchId },
    select: { id: true, code: true, name: true, endsAt: true, isActive: true },
  });
  if (!batch) {
    return NextResponse.json({ error: "Không tìm thấy đợt bán." }, { status: 404 });
  }

  const now = new Date();
  if (batch.endsAt > now && batch.isActive) {
    return NextResponse.json(
      {
        error:
          "Đợt này chưa hết hạn. Hãy đợi đến ngày hết hạn hoặc đóng đợt trước khi xóa tài khoản sinh viên.",
      },
      { status: 400 }
    );
  }

  // CHỈ tìm các tài khoản role === "STUDENT", không phải isTestAccount, không phải TEACHER/ADMIN,
  // thuộc đợt đang xóa VÀ không còn enrollment nào khác chưa hết hạn ở đợt khác.
  const batchEnrollments = await prisma.classEnrollment.findMany({
    where: {
      batchId,
      student: {
        role: "STUDENT",
        isTestAccount: false,
      },
    },
    select: {
      studentId: true,
      student: {
        select: {
          id: true,
          username: true,
          enrollments: {
            select: {
              batchId: true,
              expiresAt: true,
            },
          },
          _count: { select: { createdExams: true } },
        },
      },
    },
  });

  const candidateIds = new Set<string>();
  for (const enr of batchEnrollments) {
    const stu = enr.student;
    if (stu._count.createdExams > 0) continue;

    // Giữ lại sinh viên nếu đang có học phần khác chưa hết hạn ở đợt khác
    const hasAnotherActiveEnrollment = stu.enrollments.some(
      (other) =>
        other.batchId !== batchId &&
        (!other.expiresAt || other.expiresAt > now)
    );
    if (!hasAnotherActiveEnrollment) {
      candidateIds.add(stu.id);
    }
  }

  const batchOrderBills = await prisma.classMaterialOrder.findMany({
    where: {
      batchId,
      billFileKey: { not: null },
    },
    select: { id: true, billFileKey: true },
  });
  for (const billRow of batchOrderBills) {
    if (billRow.billFileKey) {
      await deleteUploadedStorageFile(billRow.billFileKey).catch(() => {});
    }
  }

  const deleteIds = Array.from(candidateIds);
  const deletedResult = await prisma.$transaction(async (tx) => {
    let deletedCount = 0;
    if (deleteIds.length > 0) {
      const del = await tx.user.deleteMany({
        where: {
          id: { in: deleteIds },
          role: "STUDENT",
          isTestAccount: false,
        },
      });
      deletedCount = del.count;
    }

    if (batchOrderBills.length > 0) {
      await tx.classMaterialOrder.updateMany({
        where: { id: { in: batchOrderBills.map((b) => b.id) } },
        data: {
          billFileKey: null,
          billFileName: null,
          billMimeType: null,
        },
      });
    }

    await tx.saleBatch.update({
      where: { id: batchId },
      data: {
        isActive: false,
        purgedAt: now,
        purgedCount: { increment: deletedCount },
      },
    });

    return deletedCount;
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.saleBatches,
    CACHE_TAGS.homePublic,
    CACHE_TAGS.classes,
    CACHE_TAGS.publicClasses,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.studentStatusCounts,
    CACHE_TAGS.leaderboard,
    CACHE_TAGS.peerStats
  );

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_PURGE_EXPIRED_BATCH_STUDENTS",
    detail: `Xóa ${deletedResult} tài khoản sinh viên hết hạn của đợt ${batch.code} (đã giữ nguyên Giảng viên, Admin, bài thi và tài liệu).`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    deletedCount: deletedResult,
    message: `Đã xóa ${deletedResult} tài khoản sinh viên hết hạn của đợt ${batch.code}. Tài khoản Giảng viên, Admin, bài thi và tài liệu đều được giữ nguyên.`,
  });
}
