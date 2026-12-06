import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { AdminUsersClient } from "@/components/AdminUsersClient";
import { DefaultPasswordBanner } from "@/components/DefaultPasswordBanner";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; status?: string }>;
}) {
  const [user, resolvedParams, [users, classes]] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
    Promise.all([
      prisma.user.findMany({
        orderBy: [{ role: "asc" }, { createdAt: "desc" }],
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
          status: true,
          isDefaultPassword: true,
          createdAt: true,
          enrollments: {
            select: {
              studentOrder: true,
              class: { select: { id: true, code: true, name: true } },
            },
          },
          _count: { select: { attempts: true, createdExams: true } },
        },
      }),
      prisma.class.findMany({
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true },
      }),
    ]),
  ]);

  const initialRoleFilter =
    resolvedParams.role === "STUDENT" ||
    resolvedParams.role === "TEACHER" ||
    resolvedParams.role === "ADMIN"
      ? resolvedParams.role
      : "";
  const initialStatusFilter =
    resolvedParams.status === "PENDING" ||
    resolvedParams.status === "ACTIVE" ||
    resolvedParams.status === "LOCKED"
      ? resolvedParams.status
      : "";

  const serializedUsers = users.map((u) => ({
    ...u,
    createdAt: u.createdAt.toISOString(),
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý tài khoản người dùng
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo tài khoản lẻ hoặc import hàng loạt bằng Excel/CSV; khóa/mở tài
            khoản và đặt lại mật khẩu khi sinh viên quên.
          </p>
        </div>

        {user.isDefaultPassword && <DefaultPasswordBanner className="mb-6" />}

        <AdminUsersClient
          initialUsers={serializedUsers}
          classes={classes}
          initialRoleFilter={initialRoleFilter}
          initialStatusFilter={initialStatusFilter}
        />
      </main>
    </div>
  );
}
