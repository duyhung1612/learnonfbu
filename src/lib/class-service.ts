import { Prisma, Role } from "@prisma/client";

export function normalizeClassCode(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

export function canUserManageClass(
  user: { id: string; role: Role },
  cls: { teacherId: string | null }
): boolean {
  if (user.role === "ADMIN") return true;
  return cls.teacherId === user.id || cls.teacherId === null;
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
  return tx.class.findUnique({
    where: { id: classId },
    select: {
      id: true,
      code: true,
      name: true,
      teacherId: true,
      maxCapacity: true,
      isOpen: true,
      _count: { select: { enrollments: true } },
    },
  });
}
