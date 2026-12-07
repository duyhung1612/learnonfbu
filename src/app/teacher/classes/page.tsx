import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { TeacherClassesClient } from "@/components/TeacherClassesClient";
import { TeacherClassesHeader } from "@/components/TeacherClassesHeader";
import {
  mapAndSortClassStudents,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
  VISIBLE_STUDENT_WHERE,
} from "@/lib/class-service";

export const dynamic = "force-dynamic";

export default async function TeacherClassesPage() {
  const user = await requireRole(["TEACHER", "ADMIN"]);

  const [classes, allStudents] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      include: {
        teacher: { select: { id: true, fullName: true, username: true } },
        enrollments: {
          where: { student: { isTestAccount: false } },
          select: {
            studentOrder: true,
            student: {
              select: {
                id: true,
                fullName: true,
                username: true,
                status: true,
                role: true,
                isTestAccount: true,
              },
            },
          },
        },
        departureLogs: {
          orderBy: { leftAt: "desc" },
          take: 15,
          select: {
            id: true,
            studentId: true,
            attemptsCount: true,
            leftAt: true,
            student: {
              select: { fullName: true, username: true },
            },
          },
        },
        _count: {
          select: { ...VISIBLE_ENROLLMENT_COUNT_SELECT, examAssignments: true },
        },
      },
    }),
    prisma.user.findMany({
      where: VISIBLE_STUDENT_WHERE,
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true, status: true },
    }),
  ]);

  const formattedClasses = classes.map((cls) => {
    const students = mapAndSortClassStudents(cls.enrollments);

    return {
      id: cls.id,
      code: cls.code,
      name: cls.name,
      teacherId: cls.teacherId,
      maxCapacity: cls.maxCapacity,
      isOpen: cls.isOpen,
      teacher: cls.teacher,
      examCount: cls._count.examAssignments,
      students,
      departures: cls.departureLogs.map((d) => ({
        id: d.id,
        studentId: d.studentId,
        fullName: d.student.fullName,
        username: d.student.username,
        attemptsCount: d.attemptsCount,
        leftAt: d.leftAt.toISOString(),
      })),
    };
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TeacherClassesHeader />
          <Link
            href="/teacher/classes/summary"
            className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-700"
          >
            <BarChart3 className="h-4 w-4" />
            <span>Tổng hợp Điểm Chăm &amp; Tiến độ lớp</span>
          </Link>
        </div>

        <TeacherClassesClient
          initialClasses={formattedClasses}
          allStudents={allStudents}
          currentUserId={user.id}
          isAdmin={user.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
