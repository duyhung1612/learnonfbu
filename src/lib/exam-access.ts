import { ExamStatus, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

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
}): Promise<{
  allowed: boolean;
  reason?: string;
  exam?: {
    id: string;
    title: string;
    subject: string;
    language: string;
    description: string | null;
    coverImageUrl: string | null;
    durationMinutes: number;
    maxAttempts: number;
    displayMode: "ONE_BY_ONE" | "ALL_IN_ONE";
    revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
    shuffleQuestions: boolean;
    shuffleChoices: boolean;
    antiCheatMode: string;
    blockCopyPaste: boolean;
    isMiniTest: boolean;
    openAt: Date | null;
    closeAt: Date | null;
    status: ExamStatus;
    shareCode: string;
  };
}> {
  const [student, exam] = await Promise.all([
    prisma.user.findUnique({
      where: { id: params.studentId },
      select: { role: true, status: true },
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
        durationMinutes: true,
        maxAttempts: true,
        displayMode: true,
        revealMode: true,
        shuffleQuestions: true,
        shuffleChoices: true,
        antiCheatMode: true,
        blockCopyPaste: true,
        isMiniTest: true,
        openAt: true,
        closeAt: true,
        status: true,
        shareCode: true,
        deletedAt: true,
        allowedClasses: { select: { classId: true } },
        allowedStudents: { select: { studentId: true } },
      },
    }),
  ]);

  if (!student || student.role !== "STUDENT" || student.status !== "ACTIVE") {
    return {
      allowed: false,
      reason: "Tài khoản đang chờ duyệt hoặc chưa được kích hoạt.",
    };
  }

  if (!exam || exam.deletedAt) {
    return { allowed: false, reason: "Không tìm thấy bài kiểm tra hoặc bài đã được chuyển vào thùng rác." };
  }

  if (exam.status === "DRAFT") {
    return { allowed: false, reason: "Bài kiểm tra này chưa được xuất bản." };
  }

  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId: params.studentId },
    select: { classId: true },
  });
  const studentClassIds = new Set(enrollments.map((e) => e.classId));

  const inAllowedClass = exam.allowedClasses.some((ec) =>
    studentClassIds.has(ec.classId)
  );
  const inAllowedStudent = exam.allowedStudents.some(
    (es) => es.studentId === params.studentId
  );

  // Nếu chưa cấu hình lớp/học sinh nào thì học sinh KHÔNG tự động được vào
  if (!inAllowedClass && !inAllowedStudent) {
    return {
      allowed: false,
      reason: "Bạn không nằm trong danh sách lớp hoặc học sinh được giao bài này.",
    };
  }

  return { allowed: true, exam };
}
