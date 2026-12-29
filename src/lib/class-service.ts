import { Prisma, Role, UserStatus } from "@prisma/client";
import { sortClassStudents } from "./student-order";

export { sortClassStudents, withDisplayOrders } from "./student-order";

export const VISIBLE_STUDENT_WHERE = {
  role: Role.STUDENT,
  status: UserStatus.ACTIVE,
  isTestAccount: false,
  deletedAt: null,
} as const;

export const VISIBLE_ENROLLMENT_COUNT_SELECT = {
  enrollments: {
    where: {
      approvalStatus: "APPROVED",
      student: VISIBLE_STUDENT_WHERE,
    },
  },
} as const;

export function normalizeClassCode(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

export function canUserManageClass(
  user: { id: string; role: Role },
  cls: { teacherId: string | null }
): boolean {
  if (user.role === "ADMIN") return true;
  return user.role === "TEACHER" && cls.teacherId === user.id;
}

export function checkClassJoinError(
  cls: {
    code: string;
    isOpen: boolean;
    maxCapacity: number;
    currentCount: number;
  },
  addingCount = 1
): string | null {
  if (!cls.isOpen) {
    return `Lớp học phần ${cls.code} hiện đang đóng, không thể thêm hoặc đăng ký vào lớp này.`;
  }
  if (cls.currentCount + addingCount > cls.maxCapacity) {
    return `Lớp đã đủ sĩ số (${cls.currentCount}/${cls.maxCapacity}).`;
  }
  return null;
}

export async function getClassWithEnrollmentCount(
  tx: Prisma.TransactionClient,
  classId: string
) {
  await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;
  return tx.class.findUnique({
    where: { id: classId },
    select: {
      id: true,
      code: true,
      name: true,
      teacherId: true,
      maxCapacity: true,
      isOpen: true,
      _count: { select: VISIBLE_ENROLLMENT_COUNT_SELECT },
    },
  });
}

export async function validateAndCheckStudentOrder(
  _tx: Prisma.TransactionClient,
  params: {
    classId: string;
    classCode: string;
    maxCapacity: number;
    studentOrder: number | null | undefined;
    excludeStudentId?: string;
    includeStudentIdentity?: boolean;
  }
): Promise<{ status: number; error: string } | null> {
  const { studentOrder } = params;
  if (studentOrder === null || studentOrder === undefined) {
    return null;
  }

  // Giữ nguyên số STT người dùng nhập: chỉ kiểm tra là số nguyên dương hợp lệ,
  // không giới hạn theo sĩ số lớp và không chặn trùng STT.
  if (
    !Number.isInteger(studentOrder) ||
    studentOrder < 1 ||
    studentOrder > 99999
  ) {
    return {
      status: 400,
      error: "Số thứ tự (STT) phải là số nguyên dương (từ 1 đến 99999).",
    };
  }

  return null;
}

export function mapAndSortClassStudents<
  S extends {
    id: string;
    fullName: string;
    username: string;
    status: UserStatus;
    role: Role;
    isTestAccount?: boolean;
  }
>(
  enrollments: Array<{ studentOrder: number | null; student: S }>
) {
  const onlyStudents = enrollments
    .filter((e) => e.student.role === Role.STUDENT && !e.student.isTestAccount)
    .map((e) => ({
      id: e.student.id,
      fullName: e.student.fullName,
      username: e.student.username,
      status: e.student.status,
      studentOrder: e.studentOrder,
    }));

  return sortClassStudents(onlyStudents);
}
