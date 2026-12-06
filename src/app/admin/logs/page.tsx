import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { AdminLogsClient } from "@/components/AdminLogsClient";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const user = await requireRole(["ADMIN"]);

  const logs = await prisma.accessLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 300,
    include: {
      user: { select: { fullName: true } },
      exam: { select: { title: true } },
    },
  });

  const formatted = logs.map((l) => ({
    id: l.id,
    username: l.username,
    action: l.action,
    detail: l.detail,
    ipAddress: l.ipAddress,
    createdAt: l.createdAt.toISOString(),
    fullName: l.user?.fullName ?? null,
    examTitle: l.exam?.title ?? null,
  }));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Nhật ký truy cập hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi lịch sử đăng nhập, đăng ký, bắt đầu và nộp bài kiểm tra (300 bản ghi gần nhất).
          </p>
        </div>

        <AdminLogsClient logs={formatted} />
      </main>
    </div>
  );
}
