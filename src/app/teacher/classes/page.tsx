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

  const [classes, allStudents, availableExamsRaw] = await Promise.all([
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
        materials: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
          select: {
            id: true,
            title: true,
            description: true,
            kind: true,
            formatLabel: true,
            sortOrder: true,
            isVisible: true,
            createdAt: true,
          },
        },
        materialOrders: {
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            orderCode: true,
            buyerName: true,
            buyerContact: true,
            studentCode: true,
            note: true,
            amountVnd: true,
            paymentConfirmed: true,
            enrolledAt: true,
            status: true,
            createdAt: true,
          },
        },
        examAssignments: {
          where: { exam: { deletedAt: null } },
          orderBy: { exam: { createdAt: "desc" } },
          select: {
            exam: {
              select: {
                id: true,
                title: true,
                subject: true,
                shareCode: true,
                status: true,
                revealMode: true,
                displayMode: true,
                durationMinutes: true,
                maxAttempts: true,
                openAt: true,
                closeAt: true,
                createdAt: true,
                creatorId: true,
                creator: { select: { id: true, fullName: true, username: true } },
                collaborators: {
                  where: { teacherId: user.id },
                  select: { canEdit: true },
                },
                _count: {
                  select: {
                    questions: true,
                    attempts: { where: { student: { isTestAccount: false } } },
                  },
                },
              },
            },
          },
        },
        _count: {
          select: {
            ...VISIBLE_ENROLLMENT_COUNT_SELECT,
            examAssignments: { where: { exam: { deletedAt: null } } },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: VISIBLE_STUDENT_WHERE,
      orderBy: { username: "asc" },
      select: { id: true, fullName: true, username: true, status: true },
    }),
    prisma.exam.findMany({
      where: {
        deletedAt: null,
        ...(user.role === "ADMIN"
          ? {}
          : {
              OR: [
                { creatorId: user.id },
                { collaborators: { some: { teacherId: user.id, canEdit: true } } },
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        shareCode: true,
        status: true,
        durationMinutes: true,
        _count: { select: { questions: true } },
      },
    }),
  ]);

  const formattedClasses = classes.map((cls) => {
    const students = mapAndSortClassStudents(cls.enrollments);
    const exams = cls.examAssignments.map(({ exam }) => {
      const canEdit =
        user.role === "ADMIN" ||
        exam.creatorId === user.id ||
        exam.collaborators.some((c) => c.canEdit);
      const canOpen =
        canEdit || exam.collaborators.length > 0;
      return {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        shareCode: exam.shareCode,
        status: exam.status,
        revealMode: exam.revealMode,
        displayMode: exam.displayMode,
        durationMinutes: exam.durationMinutes,
        maxAttempts: exam.maxAttempts,
        openAt: exam.openAt ? exam.openAt.toISOString() : null,
        closeAt: exam.closeAt ? exam.closeAt.toISOString() : null,
        createdAt: exam.createdAt.toISOString(),
        questionCount: exam._count.questions,
        attemptCount: exam._count.attempts,
        creator: exam.creator,
        canOpen,
        canEdit,
      };
    });

    return {
      id: cls.id,
      code: cls.code,
      name: cls.name,
      teacherId: cls.teacherId,
      maxCapacity: cls.maxCapacity,
      isOpen: cls.isOpen,
      materialPurchaseEnabled: cls.materialPurchaseEnabled,
      materialPrice: cls.materialPrice,
      materialPaymentNote: cls.materialPaymentNote,
      teacher: cls.teacher,
      examCount: exams.length,
      exams,
      students,
      materials: cls.materials.map((m) => ({
        ...m,
        createdAt: m.createdAt.toISOString(),
      })),
      materialOrders: cls.materialOrders.map((o) => ({
        ...o,
        createdAt: o.createdAt.toISOString(),
        enrolledAt: o.enrolledAt ? o.enrolledAt.toISOString() : null,
      })),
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

  const availableExams = availableExamsRaw.map((ex) => ({
    id: ex.id,
    title: ex.title,
    shareCode: ex.shareCode,
    status: ex.status,
    durationMinutes: ex.durationMinutes,
    questionCount: ex._count.questions,
  }));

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
          availableExams={availableExams}
          currentUserId={user.id}
          isAdmin={user.role === "ADMIN"}
        />
      </main>
    </div>
  );
}
