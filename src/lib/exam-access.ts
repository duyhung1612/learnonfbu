import { ExamStatus, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isEnrollmentExpired } from "@/lib/batch-queries";

export async function canTeacherManageExam(params: {
  userId: string;
  role: Role;
  examId: string;
}): Promise<{ allowed: boolean; canEdit: boolean }> {
  if (params.role === "ADMIN") {
    return { allowed: true, canEdit: true };
  }
  if (params.role !== "TEACHER") {
    return { allowed: false, canEdit: false };
  }

  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    select: {
      creatorId: true,
      collaborators: {
        where: { teacherId: params.userId },
        select: { canEdit: true },
      },
    },
  });

  if (!exam) return { allowed: false, canEdit: false };
  if (exam.creatorId === params.userId) return { allowed: true, canEdit: true };
  if (exam.collaborators.length > 0) {
    return { allowed: true, canEdit: exam.collaborators[0].canEdit };
  }
  return { allowed: false, canEdit: false };
}

export async function canStudentAccessExam(params: {
  studentId: string;
  examId: string;
  verifiedStudent?: boolean;
}): Promise<{
  allowed: boolean;
  expiredByBatch?: boolean;
  reason?: string;
  allowedClasses?: Array<{ id: string; code: string; name: string }>;
  allowedStudentIds?: string[];
  approvedEnrollments?: Array<{
    classId: string;
    studentOrder: number | null;
    class: { id: string; code: string; name: string };
  }>;
  exam?: {
    id: string;
    title: string;
    subject: string;
    language: string;
    description: string | null;
    coverImageUrl: string | null;
    updatedAt: Date;
    durationMinutes: number;
    maxAttempts: number;
    displayMode: "ONE_BY_ONE" | "ALL_IN_ONE";
    revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
    shuffleQuestions: boolean;
    shuffleChoices: boolean;
    allowPremiumShuffle: boolean;
    antiCheatMode: string;
    blockCopyPaste: boolean;
    isMiniTest: boolean;
    openAt: Date | null;
    closeAt: Date | null;
    status: ExamStatus;
    shareCode: string;
  };
}> {
  const [student, exam, enrollments] = await Promise.all([
    params.verifiedStudent
      ? Promise.resolve({
          role: "STUDENT" as Role,
          status: "ACTIVE" as const,
          deletedAt: null as Date | null,
        })
      : prisma.user.findUnique({
          where: { id: params.studentId },
          select: { role: true, status: true, deletedAt: true },
        }),
    prisma.exam.findUnique({
      where: { id: params.examId },
      select: {
        id: true,
        title: true,
        subject: true,
        language: true,
        description: true,
        coverImageUrl: true,
        updatedAt: true,
        durationMinutes: true,
        maxAttempts: true,
        displayMode: true,
        revealMode: true,
        shuffleQuestions: true,
        shuffleChoices: true,
        allowPremiumShuffle: true,
        antiCheatMode: true,
        blockCopyPaste: true,
        isMiniTest: true,
        openAt: true,
        closeAt: true,
        status: true,
        shareCode: true,
        deletedAt: true,
        allowedClasses: {
          orderBy: { class: { code: "asc" } },
          select: {
            classId: true,
            class: { select: { id: true, code: true, name: true } },
          },
        },
        allowedStudents: { select: { studentId: true } },
      },
    }),
    prisma.classEnrollment.findMany({
      where: {
        studentId: params.studentId,
        approvalStatus: "APPROVED",
      },
      orderBy: { class: { code: "asc" } },
      select: {
        classId: true,
        studentOrder: true,
        expiresAt: true,
        batch: { select: { endsAt: true, isActive: true } },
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
      reason: "Tài khoản đang bị khóa, đã xóa hoặc chưa được kích hoạt.",
    };
  }

  if (!exam || exam.deletedAt) {
    return { allowed: false, reason: "Không tìm thấy bài kiểm tra hoặc bài đã được chuyển vào thùng rác." };
  }

  if (exam.status === "DRAFT") {
    return { allowed: false, reason: "Bài kiểm tra này chưa được xuất bản." };
  }

  const allowedClasses = exam.allowedClasses.map((ec) => ec.class);
  const allowedStudentIds = exam.allowedStudents.map((es) => es.studentId);
  const approvedEnrollments = enrollments.map((e) => ({
    classId: e.classId,
    studentOrder: e.studentOrder,
    class: e.class,
  }));

  const allowedClassSet = new Set(exam.allowedClasses.map((ec) => ec.classId));
  const now = new Date();
  const matchingEnrollments = enrollments.filter((e) =>
    allowedClassSet.has(e.classId)
  );
  const hasActiveClassAccess = matchingEnrollments.some(
    (e) => !isEnrollmentExpired(e, now)
  );
  const hasExpiredClassOnly =
    matchingEnrollments.length > 0 && !hasActiveClassAccess;

  const inAllowedStudent = allowedStudentIds.includes(params.studentId);

  // Nếu chưa được duyệt vào lớp học phần nào thì KHÔNG được vào
  if (!hasActiveClassAccess && !inAllowedStudent) {
    if (hasExpiredClassOnly) {
      return {
        allowed: false,
        expiredByBatch: true,
        exam,
        allowedClasses,
        allowedStudentIds,
        approvedEnrollments,
        reason:
          "Gói học phần đợt này đã hết hạn làm bài. Bạn vẫn có thể xem lại điểm và lịch sử đã làm, hoặc mua gói đợt mới.",
      };
    }
    const pendingOrRejected =
      allowedClassSet.size > 0
        ? await prisma.classEnrollment.findFirst({
            where: {
              studentId: params.studentId,
              classId: { in: Array.from(allowedClassSet) },
              approvalStatus: { in: ["PENDING", "REJECTED"] },
            },
            orderBy: { requestedAt: "desc" },
            select: { approvalStatus: true, rejectionReason: true },
          })
        : null;
    if (pendingOrRejected?.approvalStatus === "PENDING") {
      return {
        allowed: false,
        expiredByBatch: false,
        reason:
          "Yêu cầu vào lớp của bạn đang chờ Admin hoặc giảng viên phụ trách duyệt. Bạn chưa thể làm bài cho đến khi được duyệt.",
      };
    }
    if (pendingOrRejected?.approvalStatus === "REJECTED") {
      return {
        allowed: false,
        expiredByBatch: false,
        reason: `Yêu cầu vào lớp của bạn chưa được duyệt${
          pendingOrRejected.rejectionReason
            ? ` (${pendingOrRejected.rejectionReason})`
            : ""
        }. Vui lòng liên hệ CSKH/Zalo 0356458178 để được hỗ trợ.`,
      };
    }
    return {
      allowed: false,
      expiredByBatch: false,
      reason:
        "Bạn chưa được duyệt vào học phần này hoặc chưa nằm trong danh sách lớp được giao bài.",
    };
  }

  return {
    allowed: true,
    expiredByBatch: false,
    exam,
    allowedClasses,
    allowedStudentIds,
    approvedEnrollments,
  };
}
