import Link from "next/link";
import {
  BookOpen,
  GraduationCap,
  ScrollText,
  Users,
  UserCheck,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const user = await requireRole(["ADMIN"]);

  const [
    pendingCount,
    studentCount,
    teacherCount,
    classCount,
    examCount,
    attemptCount,
    recentLogs,
  ] = await Promise.all([
    prisma.user.count({ where: { status: "PENDING" } }),
    prisma.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "TEACHER" } }),
    prisma.class.count(),
    prisma.exam.count(),
    prisma.attempt.count({ where: { status: { not: "IN_PROGRESS" } } }),
    prisma.accessLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Bảng điều khiển Quản trị viên
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Quản lý tài khoản theo MSSV, lớp học, toàn bộ bài kiểm tra và nhật ký truy cập.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/admin/users"
              className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              + Quản lý & Import tài khoản
            </Link>
            <Link
              href="/admin/classes"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Quản lý lớp
            </Link>
          </div>
        </div>

        {user.isDefaultPassword && <DefaultPasswordBanner className="mt-6" />}

        {pendingCount > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <div>
              Có <strong>{pendingCount} tài khoản sinh viên</strong> mới tự đăng ký đang{" "}
              <strong>chờ duyệt</strong>.
            </div>
            <Link
              href="/admin/users"
              className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Xem & Duyệt ngay →
            </Link>
          </div>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Học sinh</span>
              <Users className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {studentCount}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Giáo viên</span>
              <UserCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {teacherCount}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">Lớp học</span>
              <GraduationCap className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {classCount}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase">
                Bài thi / Lượt nộp
              </span>
              <BookOpen className="h-4 w-4 text-purple-600" />
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {examCount}{" "}
              <span className="text-base font-medium text-slate-500">
                / {attemptCount} lượt
              </span>
            </div>
          </div>
        </div>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ScrollText className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">
                Hoạt động gần đây
              </h2>
            </div>
            <Link
              href="/admin/logs"
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Xem toàn bộ nhật ký →
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Thời gian</th>
                  <th className="py-2.5 pr-4">Tài khoản</th>
                  <th className="py-2.5 pr-4">Hành động</th>
                  <th className="py-2.5">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      Chưa có nhật ký truy cập nào.
                    </td>
                  </tr>
                ) : (
                  recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-slate-500">
                        {new Date(log.createdAt).toLocaleString("vi-VN")}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-800">
                        {log.username}
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-medium text-blue-700">
                        {log.action}
                      </td>
                      <td className="py-2.5 text-xs text-slate-600">
                        {log.detail || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
