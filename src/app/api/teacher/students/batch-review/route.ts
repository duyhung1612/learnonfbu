import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { sendAccountApprovedEmail } from "@/lib/email";

const batchReviewSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  studentIds: z.array(z.string().min(1)).min(1).max(200),
  reason: z.string().trim().optional(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = batchReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Danh sách tài khoản hoặc thao tác xử lý hàng loạt không hợp lệ." },
      { status: 400 }
    );
  }

  const { action, studentIds } = parsed.data;
  const cleanReason = parsed.data.reason?.trim() || "";
  if (action === "REJECT" && cleanReason.length < 3) {
    return NextResponse.json(
      { error: "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự)." },
      { status: 400 }
    );
  }

  const uniqueIds = Array.from(new Set(studentIds));
  const candidates = await prisma.user.findMany({
    where: {
      id: { in: uniqueIds },
      role: "STUDENT",
      status: "PENDING",
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      email: true,
      enrollments: {
        select: {
          class: {
            select: { id: true, teacherId: true },
          },
        },
      },
    },
  });

  if (candidates.length === 0) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản chờ duyệt phù hợp để xử lý." },
      { status: 404 }
    );
  }

  if (guard.user.role === "TEACHER") {
    const unauthorized = candidates.find(
      (c) =>
        !c.enrollments.some((e) => canUserManageClass(guard.user, e.class))
    );
    if (unauthorized) {
      return NextResponse.json(
        {
          error: `Bạn không có quyền xử lý tài khoản ${unauthorized.username} vì không thuộc lớp bạn phụ trách.`,
        },
        { status: 403 }
      );
    }
  }

  const processedIds = candidates.map((c) => c.id);
  const summaryNames = candidates
    .slice(0, 8)
    .map((c) => c.username)
    .join(", ");
  const suffixMore = candidates.length > 8 ? ` (+${candidates.length - 8})` : "";

  await prisma.$transaction(async (tx) => {
    if (action === "APPROVE") {
      await tx.user.updateMany({
        where: { id: { in: processedIds }, status: "PENDING" },
        data: { status: "ACTIVE", approvedAt: new Date() },
      });
    } else {
      await tx.user.deleteMany({
        where: { id: { in: processedIds }, status: "PENDING" },
      });
    }
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.studentStatusCounts
  );

  let approvalEmailsSent = 0;
  let approvalEmailsFailed = 0;
  let approvalQuotaExceeded = false;
  if (action === "APPROVE") {
    const withEmail = candidates.filter((c) => Boolean(c.email));
    for (let idx = 0; idx < withEmail.length; idx++) {
      const cand = withEmail[idx];
      if (!cand.email) continue;
      if (approvalQuotaExceeded) {
        approvalEmailsFailed++;
        continue;
      }
      const mailRes = await sendAccountApprovedEmail({
        userId: cand.id,
        email: cand.email,
        fullName: cand.fullName,
        username: cand.username,
      }).catch(() => ({
        delivered: false,
        status: "FAILED",
        isQuotaExceeded: false,
      }));
      if (mailRes.delivered) {
        approvalEmailsSent++;
      } else {
        approvalEmailsFailed++;
        if (mailRes.isQuotaExceeded || mailRes.status === "QUOTA_EXCEEDED") {
          approvalQuotaExceeded = true;
        }
      }
      if (idx < withEmail.length - 1 && !approvalQuotaExceeded) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
  }

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action:
      action === "APPROVE"
        ? guard.user.role === "ADMIN"
          ? "ADMIN_BATCH_APPROVE"
          : "TEACHER_BATCH_APPROVE"
        : guard.user.role === "ADMIN"
        ? "ADMIN_BATCH_REJECT"
        : "TEACHER_BATCH_REJECT",
    detail:
      action === "APPROVE"
        ? `Duyệt hàng loạt ${processedIds.length} tài khoản: ${summaryNames}${suffixMore}`
        : `Từ chối hàng loạt ${processedIds.length} tài khoản (${summaryNames}${suffixMore}) — Lý do: ${cleanReason}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    action,
    count: processedIds.length,
    processedIds,
    ...(action === "APPROVE"
      ? {
          emailSentCount: approvalEmailsSent,
          emailFailedCount: approvalEmailsFailed,
          emailQuotaExceeded: approvalQuotaExceeded,
        }
      : {}),
    message:
      action === "APPROVE"
        ? approvalEmailsFailed > 0
          ? `Đã duyệt ${processedIds.length} tài khoản (gửi Gmail: ${approvalEmailsSent}, chưa gửi được: ${approvalEmailsFailed}${
              approvalQuotaExceeded
                ? " — Gmail tạm chạm giới hạn trong ngày, xem danh sách cần gửi lại ở Cài đặt > Email & Google Form"
                : ""
            }).`
          : `Đã duyệt thành công ${processedIds.length} tài khoản chờ duyệt.`
        : `Đã từ chối ${processedIds.length} yêu cầu đăng ký chờ duyệt.`,
  });
}
