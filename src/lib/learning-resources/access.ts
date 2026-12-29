import type {
  LearningResourceKind,
  LearningResourceStatus,
  Role,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isEnrollmentExpired } from "@/lib/batch-queries";

export async function canTeacherManageLearningResource(params: {
  userId: string;
  role: Role;
  resourceId: string;
}): Promise<{
  allowed: boolean;
  resource?: {
    id: string;
    classId: string;
    creatorId: string;
    kind: LearningResourceKind;
    title: string;
    chapter: string | null;
    description: string | null;
    sortOrder: number;
    status: LearningResourceStatus;
    isOpen: boolean;
    publishedAt: Date | null;
    maxViews: number | null;
    maxViewDurationMinutes: number | null;
    renderedItemCount: number;
    sourceFileKey: string;
    sourceFileName: string;
    sourceFileSize: number;
    sourceMimeType: string | null;
    deletedAt: Date | null;
    class: { id: string; code: string; name: string; teacherId: string | null };
  };
}> {
  const resource = await prisma.learningResource.findUnique({
    where: { id: params.resourceId },
    select: {
      id: true,
      classId: true,
      creatorId: true,
      kind: true,
      title: true,
      chapter: true,
      description: true,
      sortOrder: true,
      status: true,
      isOpen: true,
      publishedAt: true,
      maxViews: true,
      maxViewDurationMinutes: true,
      renderedItemCount: true,
      sourceFileKey: true,
      sourceFileName: true,
      sourceFileSize: true,
      sourceMimeType: true,
      deletedAt: true,
      class: { select: { id: true, code: true, name: true, teacherId: true } },
    },
  });

  if (!resource || resource.deletedAt) {
    return { allowed: false };
  }

  if (params.role === "ADMIN") {
    return { allowed: true, resource };
  }

  if (params.role === "TEACHER" && resource.class.teacherId === params.userId) {
    return { allowed: true, resource };
  }

  return { allowed: false };
}

export async function canStudentAccessLearningResource(params: {
  studentId: string;
  resourceId: string;
}): Promise<{
  allowed: boolean;
  statusCode?: number;
  reason?: string;
  resource?: {
    id: string;
    classId: string;
    kind: LearningResourceKind;
    title: string;
    chapter: string | null;
    description: string | null;
    sortOrder: number;
    status: LearningResourceStatus;
    isOpen: boolean;
    publishedAt: Date | null;
    maxViews: number | null;
    maxViewDurationMinutes: number | null;
    renderedItemCount: number;
    class: { id: string; code: string; name: string };
  };
}> {
  const [student, resource] = await Promise.all([
    prisma.user.findUnique({
      where: { id: params.studentId },
      select: { role: true, status: true, deletedAt: true },
    }),
    prisma.learningResource.findUnique({
      where: { id: params.resourceId },
      select: {
        id: true,
        classId: true,
        kind: true,
        title: true,
        chapter: true,
        description: true,
        sortOrder: true,
        status: true,
        isOpen: true,
        publishedAt: true,
        maxViews: true,
        maxViewDurationMinutes: true,
        renderedItemCount: true,
        deletedAt: true,
        class: { select: { id: true, code: true, name: true } },
      },
    }),
  ]);

  if (
    !student ||
    student.deletedAt ||
    student.role !== "STUDENT" ||
    student.status !== "ACTIVE"
  ) {
    return {
      allowed: false,
      statusCode: 403,
      reason: "Tài khoản đang bị khóa, đã xóa hoặc chưa được kích hoạt để xem tài liệu.",
    };
  }

  // Bản nháp (DRAFT) hoàn toàn ẩn với sinh viên như chưa tồn tại
  if (!resource || resource.deletedAt || resource.status === "DRAFT") {
    return {
      allowed: false,
      statusCode: 404,
      reason: "Không tìm thấy bài giảng / bài thực hành này.",
    };
  }

  const enrollment = await prisma.classEnrollment.findFirst({
    where: {
      classId: resource.classId,
      studentId: params.studentId,
      approvalStatus: "APPROVED",
    },
    select: {
      expiresAt: true,
      batch: { select: { endsAt: true, isActive: true } },
    },
  });

  if (!enrollment) {
    return {
      allowed: false,
      statusCode: 403,
      reason: "Bạn không thuộc lớp học phần này nên không thể xem nội dung.",
    };
  }

  if (isEnrollmentExpired(enrollment, new Date())) {
    return {
      allowed: false,
      statusCode: 403,
      reason: "Gói học phần đợt này đã hết hạn truy cập. Vui lòng gia hạn đợt mới để tiếp tục xem.",
    };
  }

  if (resource.status !== "PUBLISHED" || !resource.isOpen) {
    return {
      allowed: false,
      statusCode: 403,
      reason: "Giảng viên hiện đang đóng quyền xem tài liệu này.",
      resource,
    };
  }

  return { allowed: true, resource };
}
