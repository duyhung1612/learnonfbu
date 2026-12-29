import { prisma } from "@/lib/db/prisma";
import { isEnrollmentExpired } from "@/lib/batch-queries";
import { createDedupedUserNotifications } from "@/lib/account-lifecycle";
import type { LearningResourceKindValue } from "./types";

/**
 * Gửi thông báo web (UserNotification) tới toàn bộ sinh viên đã được duyệt & còn hạn
 * trong lớp khi bài giảng PowerPoint / bài thực hành Excel được xuất bản.
 * Dùng `createDedupedUserNotifications` theo `refId = resourceId` để không trùng lặp
 * và giữ tổng số trên Chuông luôn khớp tuyệt đối với các badge.
 */
export async function notifyClassStudentsOfLearningResource(params: {
  resourceId: string;
  classId: string;
  classCode: string;
  className: string;
  title: string;
  kind: LearningResourceKindValue;
  renderedItemCount: number;
  actorId: string;
  actorName: string;
}): Promise<number> {
  try {
    const now = new Date();
    const enrollments = await prisma.classEnrollment.findMany({
      where: {
        classId: params.classId,
        approvalStatus: "APPROVED",
        student: {
          role: "STUDENT",
          status: "ACTIVE",
          deletedAt: null,
        },
      },
      select: {
        studentId: true,
        expiresAt: true,
        batch: { select: { endsAt: true, isActive: true } },
      },
    });

    const eligibleStudentIds = Array.from(
      new Set(
        enrollments
          .filter((enr) => !isEnrollmentExpired(enr, now))
          .map((enr) => enr.studentId)
      )
    );

    if (eligibleStudentIds.length === 0) return 0;

    const isPptx = params.kind === "PPTX_LECTURE";
    const kindShort = isPptx ? "Bài giảng mới" : "Bài thực hành mới";
    const unit = isPptx ? "slide" : "sheet";
    const notifTitle = `${kindShort} lớp ${params.classCode}: ${params.title}`;
    const notifMessage = `${params.actorName} vừa xuất bản ${
      isPptx ? "bài giảng PowerPoint" : "bài thực hành Excel"
    } (${params.renderedItemCount} ${unit}) cho lớp ${params.classCode} — ${
      params.className
    }. Bấm để mở xem trực tiếp.`;

    return await createDedupedUserNotifications(
      eligibleStudentIds.map((studentId) => ({
        userId: studentId,
        type: "NEW_LEARNING_RESOURCE",
        title: notifTitle.slice(0, 180),
        message: notifMessage.slice(0, 400),
        actionUrl: `/student/resources/${params.resourceId}`,
        refId: params.resourceId,
        createdById: params.actorId,
      }))
    );
  } catch (err) {
    console.error("Notify students of learning resource error:", err);
    return 0;
  }
}
