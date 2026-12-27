import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import {
  sendAccountApprovedEmail,
  sendApprovalRejectedEmail,
} from "@/lib/email";
import { getLiveBellWorkSummary } from "@/lib/layout-request-cache";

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
      isDefaultPassword: true,
      mustChangePassword: true,
      enrollments: {
        select: {
          id: true,
          approvalStatus: true,
          class: {
            select: { id: true, code: true, teacherId: true },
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

  const now = new Date();
  const tempPasswordByUserId = new Map<string, string>();
  const approvedClassCodesByUserId = new Map<string, string[]>();

  if (action === "APPROVE") {
    for (const cand of candidates) {
      if (cand.isDefaultPassword && cand.mustChangePassword) {
        tempPasswordByUserId.set(cand.id, generateRandomTempPassword(10));
      }
      const allowedEnrollIds = cand.enrollments
        .filter(
          (e) =>
            e.approvalStatus === "PENDING" &&
            (guard.user.role === "ADMIN" || canUserManageClass(guard.user, e.class))
        )
        .map((e) => e.id);
      approvedClassCodesByUserId.set(
        cand.id,
        cand.enrollments
          .filter((e) => allowedEnrollIds.includes(e.id))
          .map((e) => e.class.code)
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    if (action === "APPROVE") {
      for (const cand of candidates) {
        const plainTemp = tempPasswordByUserId.get(cand.id);
        const pwHash = plainTemp ? await hashPassword(plainTemp) : null;
        await tx.user.update({
          where: { id: cand.id },
          data: {
            status: "ACTIVE",
            approvedAt: now,
            approvedById: guard.user.id,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
            ...(pwHash
              ? {
                  passwordHash: pwHash,
                  isDefaultPassword: true,
                  mustChangePassword: true,
                }
              : {}),
          },
        });
        const allowedEnrollIds = cand.enrollments
          .filter(
            (e) =>
              e.approvalStatus === "PENDING" &&
              (guard.user.role === "ADMIN" ||
                canUserManageClass(guard.user, e.class))
          )
          .map((e) => e.id);
        if (allowedEnrollIds.length > 0) {
          await tx.classEnrollment.updateMany({
            where: { id: { in: allowedEnrollIds } },
            data: {
              approvalStatus: "APPROVED",
              approvedAt: now,
              approvedById: guard.user.id,
              rejectedAt: null,
              rejectedById: null,
              rejectionReason: null,
            },
          });
        }
      }
    } else {
      await tx.user.updateMany({
        where: { id: { in: processedIds }, status: "PENDING" },
        data: {
          status: "REJECTED",
          rejectedAt: now,
          rejectedById: guard.user.id,
          rejectionReason: cleanReason,
          tokenVersion: { increment: 1 },
        },
      });
      await tx.classEnrollment.updateMany({
        where: { studentId: { in: processedIds }, approvalStatus: "PENDING" },
        data: {
          approvalStatus: "REJECTED",
          rejectedAt: now,
          rejectedById: guard.user.id,
          rejectionReason: cleanReason,
        },
      });
    }
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.studentStatusCounts
  );

  let approvalEmailsSent = 0;
  let approvalEmailsFailed = 0;
  let approvalQuotaExceeded = false;
  if (action === "APPROVE") {
    const { createDedupedUserNotifications } = await import(
      "@/lib/account-lifecycle"
    );
    const withTempPass = candidates.filter(
      (c) => Boolean(c.email) && Boolean(tempPasswordByUserId.get(c.id))
    );
    const webOnlyNotifs = candidates
      .filter((c) => !tempPasswordByUserId.get(c.id))
      .map((c) => {
        const clsCodes = (approvedClassCodesByUserId.get(c.id) || []).join(", ");
        return {
          userId: c.id,
          type: "CLASS_ENROLLED",
          title: "Tài khoản đã được duyệt",
          message: clsCodes
            ? `Tài khoản ${c.username} đã được duyệt vào lớp: ${clsCodes}.`
            : `Tài khoản ${c.username} đã được duyệt và sẵn sàng học.`,
          actionUrl: "/student/classes",
          refId: `approved:${c.id}`,
          createdById: guard.user.id,
        };
      });
    if (webOnlyNotifs.length > 0) {
      await createDedupedUserNotifications(webOnlyNotifs);
    }
    for (let idx = 0; idx < withTempPass.length; idx++) {
      const cand = withTempPass[idx];
      if (!cand.email) continue;
      if (approvalQuotaExceeded) {
        approvalEmailsFailed++;
        continue;
      }
      const plainTemp = tempPasswordByUserId.get(cand.id) ?? null;
      const clsCodes = (approvedClassCodesByUserId.get(cand.id) || []).join(", ");
      const mailRes = await sendAccountApprovedEmail({
        userId: cand.id,
        email: cand.email,
        fullName: cand.fullName,
        username: cand.username,
        classNameOrCode: clsCodes || undefined,
        isAutoIssuedTempPassword: Boolean(plainTemp),
        tempPassword: plainTemp,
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
      if (idx < withTempPass.length - 1 && !approvalQuotaExceeded) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
  } else {
    const withEmail = candidates.filter((c) => Boolean(c.email));
    for (let idx = 0; idx < withEmail.length; idx++) {
      const cand = withEmail[idx];
      if (!cand.email) continue;
      await sendApprovalRejectedEmail({
        dedupKey: `batch_user_rejected:${cand.id}:${Date.now()}`,
        userId: cand.id,
        email: cand.email,
        fullName: cand.fullName,
        username: cand.username,
        targetLabel: `yêu cầu đăng ký tài khoản (${cand.username})`,
        reason: cleanReason,
      }).catch(() => null);
      if (idx < withEmail.length - 1) {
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

  const bellSummary = await getLiveBellWorkSummary(
    guard.user.id,
    guard.user.role
  );

  return NextResponse.json({
    ok: true,
    action,
    count: processedIds.length,
    processedIds,
    bellSummary,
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
