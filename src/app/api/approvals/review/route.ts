import { NextResponse } from "next/server";
import { PaymentProvider, Prisma, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { canUserManageClass } from "@/lib/class-service";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import {
  fulfillOrderTransaction,
  OrderFulfillmentError,
} from "@/lib/batch-access";
import {
  extractEmailFromContact,
  sendAccountApprovedEmail,
  sendApprovalRejectedEmail,
  sendEnrollmentApprovedEmail,
} from "@/lib/email";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const reviewSchema = z.object({
  targetType: z.enum([
    "ACCOUNT",
    "ENROLLMENT",
    "ORDER",
    "SOURCE_REVIEW_USER",
    "SOURCE_REVIEW_ENROLLMENT",
    "ARCHIVE",
  ]),
  targetId: z.string().trim().min(1),
  action: z.enum(["APPROVE", "REJECT", "KEEP", "ARCHIVE_DELETE", "RESTORE"]),
  reason: z.string().trim().max(400).optional(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Yêu cầu xử lý duyệt không hợp lệ." },
      { status: 400 }
    );
  }

  const { targetType, targetId, action } = parsed.data;
  const cleanReason = parsed.data.reason?.trim() || "";
  const isAdmin = guard.user.role === "ADMIN";
  const now = new Date();
  const ipInfo = extractClientIpInfo(request);

  if (action === "REJECT" && cleanReason.length < 3) {
    return NextResponse.json(
      { error: "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự)." },
      { status: 400 }
    );
  }

  try {
    // 1. DUYỆT / TỪ CHỐI TÀI KHOẢN
    if (targetType === "ACCOUNT") {
      if (action !== "APPROVE" && action !== "REJECT") {
        return NextResponse.json({ error: "Thao tác không hợp lệ." }, { status: 400 });
      }
      const target = await prisma.user.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          role: true,
          status: true,
          isDefaultPassword: true,
          mustChangePassword: true,
          enrollments: {
            select: {
              id: true,
              approvalStatus: true,
              sourceOrderId: true,
              class: { select: { id: true, code: true, teacherId: true } },
            },
          },
        },
      });
      if (!target || target.role !== "STUDENT") {
        return NextResponse.json({ error: "Không tìm thấy tài khoản sinh viên." }, { status: 404 });
      }
      if (!isAdmin) {
        const managesAny = target.enrollments.some((e) =>
          canUserManageClass(guard.user, e.class)
        );
        if (!managesAny) {
          return NextResponse.json(
            { error: "Bạn chỉ được duyệt tài khoản đăng ký vào lớp mình phụ trách." },
            { status: 403 }
          );
        }
      }

      if (action === "APPROVE") {
        let tempPassword: string | null = null;
        let passwordHash: string | null = null;
        if (target.isDefaultPassword && target.mustChangePassword) {
          tempPassword = generateRandomTempPassword(10);
          passwordHash = await hashPassword(tempPassword);
        }
        const enrollIdsToApprove = target.enrollments
          .filter(
            (e) =>
              e.approvalStatus === "PENDING" &&
              (isAdmin || canUserManageClass(guard.user, e.class))
          )
          .map((e) => e.id);
        const orderIdsToApprove = target.enrollments
          .filter((e) => enrollIdsToApprove.includes(e.id) && e.sourceOrderId)
          .map((e) => e.sourceOrderId as string);

        await prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: target.id },
            data: {
              status: "ACTIVE",
              approvedAt: now,
              approvedById: guard.user.id,
              rejectedAt: null,
              rejectedById: null,
              rejectionReason: null,
              ...(passwordHash
                ? {
                    passwordHash,
                    isDefaultPassword: true,
                    mustChangePassword: true,
                  }
                : {}),
            },
          });
          if (enrollIdsToApprove.length > 0) {
            await tx.classEnrollment.updateMany({
              where: { id: { in: enrollIdsToApprove } },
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
          if (orderIdsToApprove.length > 0) {
            await tx.classMaterialOrder.updateMany({
              where: { id: { in: orderIdsToApprove }, approvalStatus: "PENDING" },
              data: {
                status: "CONFIRMED",
                approvalStatus: "APPROVED",
                reviewedById: guard.user.id,
                reviewedAt: now,
                enrolledAt: now,
                fulfilledAt: now,
              },
            });
          }
        });

        const approvedCodes = target.enrollments
          .filter((e) => enrollIdsToApprove.includes(e.id))
          .map((e) => e.class.code)
          .join(", ");

        let emailDelivered = false;
        if (target.email) {
          const mailRes = await sendAccountApprovedEmail({
            userId: target.id,
            email: target.email,
            fullName: target.fullName,
            username: target.username,
            classNameOrCode: approvedCodes || undefined,
            isAutoIssuedTempPassword: Boolean(tempPassword),
            tempPassword,
          }).catch(() => ({ delivered: false }));
          emailDelivered = Boolean(mailRes.delivered);
        }

        revalidateCacheTagsNow(
          CACHE_TAGS.classes,
          CACHE_TAGS.registerClasses,
          CACHE_TAGS.studentStatusCounts
        );
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: isAdmin ? "ADMIN_APPROVE_USER" : "TEACHER_APPROVE_STUDENT",
          detail: `Duyệt tài khoản ${target.username} (${target.fullName})${
            approvedCodes ? ` · Mở lớp: ${approvedCodes}` : ""
          }${emailDelivered ? " · Đã gửi Gmail xác nhận" : ""}`,
          ...ipInfo,
        });

        return NextResponse.json({
          ok: true,
          message: `Đã duyệt tài khoản ${target.username}${
            approvedCodes ? ` và mở lớp ${approvedCodes}` : ""
          }${emailDelivered ? " (đã gửi Gmail xác nhận)." : "."}`,
        });
      }

      // REJECT ACCOUNT (không xóa cứng!)
      const pendingEnrollIds = target.enrollments
        .filter((e) => e.approvalStatus === "PENDING")
        .map((e) => e.id);
      const pendingOrderIds = target.enrollments
        .filter((e) => pendingEnrollIds.includes(e.id) && e.sourceOrderId)
        .map((e) => e.sourceOrderId as string);

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: target.id },
          data: {
            status: "REJECTED",
            rejectedAt: now,
            rejectedById: guard.user.id,
            rejectionReason: cleanReason,
            tokenVersion: { increment: 1 },
          },
        });
        if (pendingEnrollIds.length > 0) {
          await tx.classEnrollment.updateMany({
            where: { id: { in: pendingEnrollIds } },
            data: {
              approvalStatus: "REJECTED",
              rejectedAt: now,
              rejectedById: guard.user.id,
              rejectionReason: cleanReason,
            },
          });
        }
        if (pendingOrderIds.length > 0) {
          // Chỉ hủy đơn miễn phí chưa thanh toán; đơn ĐÃ thanh toán giữ nguyên status=CONFIRMED
          await tx.classMaterialOrder.updateMany({
            where: {
              id: { in: pendingOrderIds },
              paymentConfirmed: false,
              status: "PENDING",
            },
            data: {
              status: "CANCELLED",
              approvalStatus: "REJECTED",
              reviewedById: guard.user.id,
              reviewedAt: now,
              rejectionReason: cleanReason,
            },
          });
          await tx.classMaterialOrder.updateMany({
            where: {
              id: { in: pendingOrderIds },
              OR: [{ paymentConfirmed: true }, { status: "CONFIRMED" }],
            },
            data: {
              approvalStatus: "REJECTED",
              reviewedById: guard.user.id,
              reviewedAt: now,
              rejectionReason: cleanReason,
            },
          });
        }
      });

      if (target.email) {
        await sendApprovalRejectedEmail({
          dedupKey: `account_rejected:${target.id}:${Date.now()}`,
          userId: target.id,
          email: target.email,
          fullName: target.fullName,
          username: target.username,
          targetLabel: `tài khoản ${target.username}`,
          reason: cleanReason,
        }).catch(() => null);
      }

      revalidateCacheTagsNow(
        CACHE_TAGS.classes,
        CACHE_TAGS.registerClasses,
        CACHE_TAGS.studentStatusCounts
      );
      await recordAccessLog({
        userId: guard.user.id,
        username: guard.user.username,
        action: isAdmin ? "ADMIN_REJECT_USER" : "TEACHER_REJECT_STUDENT",
        detail: `Từ chối tài khoản ${target.username} (${target.fullName}) — Lý do: ${cleanReason}`,
        ...ipInfo,
      });

      return NextResponse.json({
        ok: true,
        message: `Đã từ chối tài khoản ${target.username} (giữ trạng thái Đã từ chối & đã gửi thông báo nếu có Gmail).`,
      });
    }

    // 2. DUYỆT / TỪ CHỐI YÊU CẦU VÀO LỚP
    if (targetType === "ENROLLMENT") {
      if (action !== "APPROVE" && action !== "REJECT") {
        return NextResponse.json({ error: "Thao tác không hợp lệ." }, { status: 400 });
      }
      const enr = await prisma.classEnrollment.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          classId: true,
          studentId: true,
          approvalStatus: true,
          sourceOrderId: true,
          requestEmail: true,
          requestName: true,
          class: { select: { id: true, code: true, name: true, teacherId: true } },
          student: {
            select: {
              id: true,
              username: true,
              fullName: true,
              email: true,
              status: true,
              isDefaultPassword: true,
              mustChangePassword: true,
            },
          },
        },
      });
      if (!enr) {
        return NextResponse.json({ error: "Không tìm thấy yêu cầu vào lớp." }, { status: 404 });
      }
      if (!canUserManageClass(guard.user, enr.class)) {
        return NextResponse.json(
          { error: "Bạn chỉ được duyệt yêu cầu vào lớp do mình phụ trách." },
          { status: 403 }
        );
      }

      const linkedOrder = enr.sourceOrderId
        ? await prisma.classMaterialOrder.findUnique({
            where: { id: enr.sourceOrderId },
            select: {
              id: true,
              orderCode: true,
              amountVnd: true,
              paymentConfirmed: true,
              gatewayTxId: true,
              status: true,
            },
          })
        : null;

      if (action === "APPROVE") {
        let activatedUser = false;
        let tempPassword: string | null = null;
        let pwHash: string | null = null;
        if (enr.student.status === "PENDING") {
          activatedUser = true;
          if (enr.student.isDefaultPassword && enr.student.mustChangePassword) {
            tempPassword = generateRandomTempPassword(10);
            pwHash = await hashPassword(tempPassword);
          }
        }

        await prisma.$transaction(async (tx) => {
          await tx.classEnrollment.update({
            where: { id: enr.id },
            data: {
              approvalStatus: "APPROVED",
              approvedAt: now,
              approvedById: guard.user.id,
              rejectedAt: null,
              rejectedById: null,
              rejectionReason: null,
            },
          });
          if (activatedUser) {
            await tx.user.update({
              where: { id: enr.student.id },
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
          }
          if (linkedOrder) {
            await tx.classMaterialOrder.update({
              where: { id: linkedOrder.id },
              data: {
                status: "CONFIRMED",
                approvalStatus: "APPROVED",
                reviewedById: guard.user.id,
                reviewedAt: now,
                enrolledAt: now,
                fulfilledAt: now,
                rejectionReason: null,
              },
            });
          }
        });

        const toEmail = enr.student.email || enr.requestEmail;
        if (toEmail) {
          if (activatedUser) {
            await sendAccountApprovedEmail({
              userId: enr.student.id,
              email: toEmail,
              fullName: enr.student.fullName,
              username: enr.student.username,
              classNameOrCode: `${enr.class.code} — ${enr.class.name}`,
              orderCode: linkedOrder?.orderCode ?? null,
              isAutoIssuedTempPassword: Boolean(tempPassword),
              tempPassword,
            }).catch(() => null);
          } else {
            await sendEnrollmentApprovedEmail({
              enrollmentId: enr.id,
              userId: enr.student.id,
              email: toEmail,
              fullName: enr.student.fullName,
              username: enr.student.username,
              classNameOrCode: `${enr.class.code} — ${enr.class.name}`,
            }).catch(() => null);
          }
        }

        revalidateCacheTagsNow(
          CACHE_TAGS.classes,
          CACHE_TAGS.registerClasses,
          CACHE_TAGS.studentStatusCounts
        );
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: isAdmin ? "ADMIN_APPROVE_ENROLLMENT" : "TEACHER_APPROVE_ENROLLMENT",
          detail: `Duyệt ${enr.student.username} (${enr.student.fullName}) vào lớp ${enr.class.code}${
            activatedUser ? " (kèm kích hoạt TK)" : ""
          }`,
          ...ipInfo,
        });

        return NextResponse.json({
          ok: true,
          message: `Đã duyệt ${enr.student.username} vào lớp ${enr.class.code}.`,
        });
      }

      // REJECT ENROLLMENT
      const isPaid = Boolean(
        linkedOrder &&
          (linkedOrder.amountVnd ?? 0) > 0 &&
          (linkedOrder.paymentConfirmed ||
            Boolean(linkedOrder.gatewayTxId) ||
            linkedOrder.status === "CONFIRMED")
      );

      await prisma.$transaction(async (tx) => {
        await tx.classEnrollment.update({
          where: { id: enr.id },
          data: {
            approvalStatus: "REJECTED",
            rejectedAt: now,
            rejectedById: guard.user.id,
            rejectionReason: cleanReason,
          },
        });
        if (linkedOrder) {
          await tx.classMaterialOrder.update({
            where: { id: linkedOrder.id },
            data: {
              // Đơn ĐÃ thanh toán: giữ nguyên status=CONFIRMED & lịch sử thanh toán!
              ...(isPaid ? {} : { status: "CANCELLED" }),
              approvalStatus: "REJECTED",
              reviewedById: guard.user.id,
              reviewedAt: now,
              rejectionReason: cleanReason,
            },
          });
        }
      });

      const toEmail = enr.student.email || enr.requestEmail;
      if (toEmail) {
        await sendApprovalRejectedEmail({
          dedupKey: `enroll_rejected:${enr.id}:${Date.now()}`,
          userId: enr.student.id,
          email: toEmail,
          fullName: enr.requestName || enr.student.fullName,
          username: enr.student.username,
          targetLabel: `lớp ${enr.class.code} — ${enr.class.name}`,
          reason: cleanReason,
          isPaidOrder: isPaid,
          orderCode: linkedOrder?.orderCode ?? null,
        }).catch(() => null);
      }

      revalidateCacheTagsNow(CACHE_TAGS.classes, CACHE_TAGS.registerClasses);
      await recordAccessLog({
        userId: guard.user.id,
        username: guard.user.username,
        action: isAdmin ? "ADMIN_REJECT_ENROLLMENT" : "TEACHER_REJECT_ENROLLMENT",
        detail: `Từ chối ${enr.student.username} vào lớp ${enr.class.code} — Lý do: ${cleanReason}${
          isPaid ? ` (GIỮ NGUYÊN đơn đã thanh toán ${linkedOrder?.orderCode})` : ""
        }`,
        ...ipInfo,
      });

      return NextResponse.json({
        ok: true,
        message: isPaid
          ? `Đã từ chối mở lớp ${enr.class.code}. Đơn ĐÃ thanh toán ${linkedOrder?.orderCode} được giữ nguyên lịch sử để Admin xử lý hoàn/đổi.`
          : `Đã từ chối yêu cầu vào lớp ${enr.class.code} của ${enr.student.username}.`,
      });
    }

    // 3. DUYỆT / TỪ CHỐI ĐƠN THANH TOÁN
    if (targetType === "ORDER") {
      if (action !== "APPROVE" && action !== "REJECT") {
        return NextResponse.json({ error: "Thao tác không hợp lệ." }, { status: 400 });
      }
      const order = await prisma.classMaterialOrder.findUnique({
        where: { id: targetId },
        include: {
          class: { select: { id: true, code: true, name: true, teacherId: true } },
          extraClass: { select: { id: true, code: true, teacherId: true } },
          user: { select: { id: true, username: true, fullName: true, email: true } },
        },
      });
      if (!order) {
        return NextResponse.json({ error: "Không tìm thấy đơn đăng ký." }, { status: 404 });
      }
      const canManage =
        isAdmin ||
        canUserManageClass(guard.user, order.class) ||
        Boolean(order.extraClass && canUserManageClass(guard.user, order.extraClass));
      if (!canManage) {
        return NextResponse.json(
          { error: "Bạn chỉ được duyệt đơn thuộc lớp mình phụ trách." },
          { status: 403 }
        );
      }

      if (action === "APPROVE") {
        const res = await fulfillOrderTransaction({
          orderId: order.id,
          provider: order.paymentProvider || PaymentProvider.MANUAL,
          reviewerId: guard.user.id,
          approvalGranted: true,
        });
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: isAdmin ? "ADMIN_APPROVE_ORDER" : "TEACHER_APPROVE_ORDER",
          detail: `Duyệt đơn ${order.orderCode} (${order.class.code}) -> ${
            res.studentUsername || "Khách"
          }`,
          ...ipInfo,
        });
        return NextResponse.json({
          ok: true,
          message: `Đã duyệt đơn ${order.orderCode} và mở lớp ${
            res.enrolledClassCodes.join(", ") || order.class.code
          }.`,
        });
      }

      // REJECT ORDER: giữ nguyên đơn đã thanh toán!
      const isPaid =
        (order.amountVnd ?? 0) > 0 &&
        (order.paymentConfirmed ||
          Boolean(order.gatewayTxId) ||
          order.status === "CONFIRMED");

      await prisma.$transaction(async (tx) => {
        await tx.classMaterialOrder.update({
          where: { id: order.id },
          data: {
            ...(isPaid ? {} : { status: "CANCELLED" }),
            approvalStatus: "REJECTED",
            reviewedById: guard.user.id,
            reviewedAt: now,
            rejectionReason: cleanReason,
          },
        });
        await tx.classEnrollment.updateMany({
          where: { sourceOrderId: order.id, approvalStatus: "PENDING" },
          data: {
            approvalStatus: "REJECTED",
            rejectedById: guard.user.id,
            rejectedAt: now,
            rejectionReason: cleanReason,
          },
        });
      });

      const email = order.user?.email || extractEmailFromContact(order.buyerContact);
      if (email) {
        await sendApprovalRejectedEmail({
          dedupKey: `order_rejected:${order.id}:${Date.now()}`,
          userId: order.userId,
          email,
          fullName: order.user?.fullName || order.buyerName,
          username: order.user?.username || order.studentCode,
          targetLabel: `đơn ${order.orderCode} (${order.class.code})`,
          reason: cleanReason,
          isPaidOrder: isPaid,
          orderCode: order.orderCode,
        }).catch(() => null);
      }

      revalidateCacheTagsNow(CACHE_TAGS.classes, CACHE_TAGS.registerClasses);
      await recordAccessLog({
        userId: guard.user.id,
        username: guard.user.username,
        action: isAdmin ? "ADMIN_REJECT_ORDER" : "TEACHER_REJECT_ORDER",
        detail: `Từ chối duyệt đơn ${order.orderCode} — Lý do: ${cleanReason}${
          isPaid ? " (GIỮ NGUYÊN đơn đã thanh toán)" : ""
        }`,
        ...ipInfo,
      });

      return NextResponse.json({
        ok: true,
        message: isPaid
          ? `Đã từ chối mở lớp cho đơn ${order.orderCode}. Đơn ĐÃ thanh toán vẫn được giữ nguyên để Admin xử lý hoàn/đổi.`
          : `Đã từ chối đơn ${order.orderCode}.`,
      });
    }

    // Các thao tác KIỂM TRA NGUỒN & KHO LƯU TRỮ chỉ dành cho ADMIN
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên mới có quyền kiểm tra nguồn và khôi phục kho lưu trữ." },
        { status: 403 }
      );
    }

    if (targetType === "SOURCE_REVIEW_USER") {
      const target = await prisma.user.findUnique({
        where: { id: targetId },
        include: { enrollments: true },
      });
      if (!target) {
        return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
      }
      if (action === "KEEP") {
        await prisma.user.update({
          where: { id: target.id },
          data: { needsSourceReview: false, sourceReviewReason: null },
        });
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: "ADMIN_SOURCE_REVIEW_KEEP",
          detail: `Xác nhận giữ nguyên tài khoản ${target.username} (${target.fullName})`,
          ...ipInfo,
        });
        return NextResponse.json({ ok: true, message: `Đã xác nhận giữ lại ${target.username}.` });
      }
      if (action === "ARCHIVE_DELETE") {
        if (target.role !== "STUDENT") {
          return NextResponse.json({ error: "Không thể xóa tài khoản Admin/giáo viên." }, { status: 400 });
        }
        const reason = cleanReason || target.sourceReviewReason || "Admin duyệt xóa sau khi kiểm tra nguồn";
        await prisma.$transaction(async (tx) => {
          await tx.deletedRecordArchive.create({
            data: {
              entityType: "USER",
              entityId: target.id,
              label: `${target.username} — ${target.fullName}`,
              category: target.registrationSource || "SOURCE_REVIEW",
              reason,
              snapshot: {
                id: target.id,
                fullName: target.fullName,
                username: target.username,
                email: target.email,
                phone: target.phone,
                major: target.major,
                role: target.role,
                status: target.status,
                gender: target.gender,
                registrationSource: target.registrationSource,
                createdAt: target.createdAt.toISOString(),
                enrollments: target.enrollments.map((e) => ({
                  id: e.id,
                  classId: e.classId,
                  studentOrder: e.studentOrder,
                  approvalStatus: e.approvalStatus,
                  requestSource: e.requestSource,
                  sourceOrderId: e.sourceOrderId,
                  createdAt: e.createdAt.toISOString(),
                })),
              } as Prisma.InputJsonValue,
              deletedById: guard.user.id,
              deletedByUsername: guard.user.username,
            },
          });
          await tx.user.delete({ where: { id: target.id } });
        });
        revalidateCacheTagsNow(
          CACHE_TAGS.classes,
          CACHE_TAGS.registerClasses,
          CACHE_TAGS.studentStatusCounts
        );
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: "ADMIN_ARCHIVE_USER",
          detail: `Chuyển TK ${target.username} (${target.fullName}) vào kho lưu trữ — Lý do: ${reason}`,
          ...ipInfo,
        });
        return NextResponse.json({
          ok: true,
          message: `Đã chuyển tài khoản ${target.username} vào kho lưu trữ (có thể khôi phục).`,
        });
      }
    }

    if (targetType === "SOURCE_REVIEW_ENROLLMENT") {
      const enr = await prisma.classEnrollment.findUnique({
        where: { id: targetId },
        include: {
          class: { select: { code: true, name: true } },
          student: { select: { username: true, fullName: true } },
        },
      });
      if (!enr) {
        return NextResponse.json({ error: "Không tìm thấy quyền vào lớp." }, { status: 404 });
      }
      if (action === "KEEP") {
        await prisma.classEnrollment.update({
          where: { id: enr.id },
          data: { needsSourceReview: false, sourceReviewReason: null },
        });
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: "ADMIN_SOURCE_REVIEW_KEEP",
          detail: `Xác nhận giữ quyền vào lớp ${enr.class.code} của ${enr.student.username}`,
          ...ipInfo,
        });
        return NextResponse.json({
          ok: true,
          message: `Đã xác nhận giữ lớp ${enr.class.code} cho ${enr.student.username}.`,
        });
      }
      if (action === "ARCHIVE_DELETE") {
        const reason = cleanReason || enr.sourceReviewReason || "Admin gỡ lớp sau khi kiểm tra nguồn";
        await prisma.$transaction(async (tx) => {
          await tx.deletedRecordArchive.create({
            data: {
              entityType: "CLASS_ENROLLMENT",
              entityId: enr.id,
              label: `${enr.student.username} -> ${enr.class.code}`,
              category: enr.requestSource || "SOURCE_REVIEW",
              reason,
              snapshot: {
                id: enr.id,
                classId: enr.classId,
                studentId: enr.studentId,
                studentOrder: enr.studentOrder,
                batchId: enr.batchId,
                expiresAt: enr.expiresAt ? enr.expiresAt.toISOString() : null,
                sourceOrderId: enr.sourceOrderId,
                approvalStatus: enr.approvalStatus,
                requestSource: enr.requestSource,
                requestedAt: enr.requestedAt.toISOString(),
                createdAt: enr.createdAt.toISOString(),
              } as Prisma.InputJsonValue,
              deletedById: guard.user.id,
              deletedByUsername: guard.user.username,
            },
          });
          await tx.classEnrollment.delete({ where: { id: enr.id } });
          if (enr.sourceOrderId) {
            await tx.classMaterialOrder.updateMany({
              where: { id: enr.sourceOrderId, amountVnd: 0 },
              data: {
                status: "CANCELLED",
                approvalStatus: "REJECTED",
                rejectionReason: reason,
              },
            });
          }
        });
        revalidateCacheTagsNow(CACHE_TAGS.classes, CACHE_TAGS.registerClasses);
        await recordAccessLog({
          userId: guard.user.id,
          username: guard.user.username,
          action: "ADMIN_ARCHIVE_ENROLLMENT",
          detail: `Gỡ lớp ${enr.class.code} khỏi ${enr.student.username} (lưu kho khôi phục) — Lý do: ${reason}`,
          ...ipInfo,
        });
        return NextResponse.json({
          ok: true,
          message: `Đã gỡ lớp ${enr.class.code} khỏi ${enr.student.username} (lưu trong kho lưu trữ).`,
        });
      }
    }

    if (targetType === "ARCHIVE" && action === "RESTORE") {
      const rec = await prisma.deletedRecordArchive.findUnique({
        where: { id: targetId },
      });
      if (!rec) {
        return NextResponse.json({ error: "Không tìm thấy bản ghi lưu trữ." }, { status: 404 });
      }
      if (rec.restoredAt) {
        return NextResponse.json({ error: "Bản ghi này đã được khôi phục trước đó." }, { status: 409 });
      }
      const snap = rec.snapshot as Record<string, unknown>;

      if (rec.entityType === "USER") {
        const username = String(snap.username || "");
        if (!username) {
          return NextResponse.json({ error: "Dữ liệu lưu trữ thiếu MSSV." }, { status: 400 });
        }
        const exists = await prisma.user.findUnique({ where: { username } });
        if (exists) {
          return NextResponse.json(
            { error: `MSSV ${username} hiện đã tồn tại trên hệ thống, không thể khôi phục trùng.` },
            { status: 409 }
          );
        }
        const tempPwHash = await hashPassword(generateRandomTempPassword(16));
        const restoredEnrolls = Array.isArray(snap.enrollments)
          ? (snap.enrollments as Array<Record<string, unknown>>)
          : [];
        await prisma.$transaction(async (tx) => {
          const restored = await tx.user.create({
            data: {
              fullName: String(snap.fullName || username),
              username,
              email: typeof snap.email === "string" ? snap.email : null,
              phone: typeof snap.phone === "string" ? snap.phone : null,
              major: typeof snap.major === "string" ? snap.major : null,
              passwordHash: tempPwHash,
              role: Role.STUDENT,
              status: "PENDING",
              registrationSource: "WEB_DIRECT",
              isDefaultPassword: true,
              mustChangePassword: true,
              needsSourceReview: true,
              sourceReviewReason: `Khôi phục từ kho lưu trữ (${rec.reason})`,
            },
          });
          for (const e of restoredEnrolls) {
            const cid = String(e.classId || "");
            if (!cid) continue;
            const clsExists = await tx.class.findUnique({
              where: { id: cid },
              select: { id: true },
            });
            if (!clsExists) continue;
            await tx.classEnrollment.create({
              data: {
                classId: cid,
                studentId: restored.id,
                approvalStatus: "PENDING",
                requestSource: "WEB_DIRECT",
                requestedAt: now,
              },
            });
          }
          await tx.deletedRecordArchive.update({
            where: { id: rec.id },
            data: { restoredAt: now, restoredById: guard.user.id },
          });
        });
      } else if (rec.entityType === "CLASS_ENROLLMENT") {
        const classId = String(snap.classId || "");
        const studentId = String(snap.studentId || "");
        if (!classId || !studentId) {
          return NextResponse.json({ error: "Dữ liệu lưu trữ thiếu lớp hoặc sinh viên." }, { status: 400 });
        }
        await prisma.$transaction(async (tx) => {
          await tx.classEnrollment.upsert({
            where: { classId_studentId: { classId, studentId } },
            create: {
              classId,
              studentId,
              approvalStatus: "PENDING",
              requestSource: "WEB_DIRECT",
              requestedAt: now,
              needsSourceReview: true,
              sourceReviewReason: `Khôi phục từ kho lưu trữ (${rec.reason})`,
            },
            update: {
              approvalStatus: "PENDING",
              needsSourceReview: true,
              sourceReviewReason: `Khôi phục từ kho lưu trữ (${rec.reason})`,
            },
          });
          await tx.deletedRecordArchive.update({
            where: { id: rec.id },
            data: { restoredAt: now, restoredById: guard.user.id },
          });
        });
      } else if (rec.entityType === "MATERIAL_ORDER") {
        const orderCode = String(snap.orderCode || "");
        const classId = String(snap.classId || "");
        if (!orderCode || !classId) {
          return NextResponse.json(
            { error: "Dữ liệu lưu trữ đơn hàng thiếu mã đơn hoặc lớp." },
            { status: 400 }
          );
        }
        const existsOrder = await prisma.classMaterialOrder.findUnique({
          where: { orderCode },
          select: { id: true },
        });
        if (existsOrder) {
          return NextResponse.json(
            { error: `Mã đơn ${orderCode} hiện đã tồn tại trên hệ thống.` },
            { status: 409 }
          );
        }
        const clsExists = await prisma.class.findUnique({
          where: { id: classId },
          select: { id: true },
        });
        if (!clsExists) {
          return NextResponse.json(
            { error: "Lớp học phần gốc của đơn không còn tồn tại." },
            { status: 409 }
          );
        }
        const userIdCandidate =
          typeof snap.userId === "string" && snap.userId ? snap.userId : null;
        const userStillExists = userIdCandidate
          ? Boolean(
              await prisma.user.findUnique({
                where: { id: userIdCandidate },
                select: { id: true },
              })
            )
          : false;
        await prisma.$transaction(async (tx) => {
          await tx.classMaterialOrder.create({
            data: {
              orderCode,
              orderType:
                snap.orderType === "BUNDLE_2_MODULES" ||
                snap.orderType === "EXTRA_ATTEMPTS"
                  ? snap.orderType
                  : "SINGLE_MODULE",
              paymentProvider:
                snap.paymentProvider === "SEPAY_VIETQR" ||
                snap.paymentProvider === "MOMO"
                  ? snap.paymentProvider
                  : PaymentProvider.MANUAL,
              classId,
              userId: userStillExists ? userIdCandidate : null,
              buyerName: String(snap.buyerName || orderCode),
              buyerContact: String(snap.buyerContact || ""),
              studentCode:
                typeof snap.studentCode === "string" ? snap.studentCode : null,
              note: typeof snap.note === "string" ? snap.note : null,
              amountVnd:
                typeof snap.amountVnd === "number" ? snap.amountVnd : 0,
              paymentConfirmed: false,
              status: "PENDING",
              approvalStatus: "PENDING",
            },
          });
          await tx.deletedRecordArchive.update({
            where: { id: rec.id },
            data: { restoredAt: now, restoredById: guard.user.id },
          });
        });
      }

      revalidateCacheTagsNow(
        CACHE_TAGS.classes,
        CACHE_TAGS.registerClasses,
        CACHE_TAGS.studentStatusCounts
      );
      await recordAccessLog({
        userId: guard.user.id,
        username: guard.user.username,
        action: "ADMIN_RESTORE_ARCHIVE",
        detail: `Khôi phục ${rec.entityType} (${rec.label}) về trạng thái chờ duyệt`,
        ...ipInfo,
      });
      return NextResponse.json({
        ok: true,
        message: `Đã khôi phục "${rec.label}" về trạng thái chờ duyệt để kiểm tra lại.`,
      });
    }

    return NextResponse.json({ error: "Thao tác không được hỗ trợ." }, { status: 400 });
  } catch (err) {
    if (err instanceof OrderFulfillmentError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Approvals review error:", err);
    return NextResponse.json(
      { error: "Không thể xử lý yêu cầu duyệt lúc này." },
      { status: 500 }
    );
  }
}
