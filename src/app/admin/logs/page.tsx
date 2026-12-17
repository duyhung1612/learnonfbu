import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";
import { AdminLogsClient } from "@/components/AdminLogsClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Nhật ký Hệ thống",
  description: "Theo dõi nhật ký truy cập, làm bài và thao tác quản trị.",
  canonicalPath: "/admin/logs",
  noIndex: true,
});

const PAGE_SIZE = 25;

export default async function AdminLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string; action?: string }>;
}) {
  const user = await requireRole(["ADMIN"]);
  const resolved = await searchParams;
  const rawPage = Number(resolved.page);
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const q = (resolved.q || "").trim();
  const action = (resolved.action || "").trim();

  const where: Prisma.AccessLogWhereInput = {
    ...(action ? { action } : {}),
    ...(q
      ? {
          OR: [
            { username: { contains: q, mode: "insensitive" } },
            { detail: { contains: q, mode: "insensitive" } },
            { user: { fullName: { contains: q, mode: "insensitive" } } },
            { exam: { title: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [totalCount, distinctActionRows, dbTotalCount] = await Promise.all([
    prisma.accessLog.count({ where }),
    prisma.accessLog.findMany({
      distinct: ["action"],
      select: { action: true },
      orderBy: { action: "asc" },
    }),
    q || action ? prisma.accessLog.count() : Promise.resolve(null),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(requestedPage, totalPages);

  const logs = await prisma.accessLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (safePage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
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

  const overallCount = dbTotalCount ?? totalCount;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Nhật ký truy cập hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi toàn bộ lịch sử đăng nhập, đăng ký, bắt đầu và nộp bài kiểm tra
            {" · "}25 bản ghi mỗi trang · Tổng{" "}
            <strong className="text-slate-900">{overallCount}</strong> bản ghi trong cơ sở dữ liệu.
          </p>
        </div>

        <AdminLogsClient
          logs={formatted}
          page={safePage}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={PAGE_SIZE}
          initialSearch={q}
          initialAction={action}
          actionOptions={distinctActionRows.map((a) => a.action)}
        />
      </main>
    </div>
  );
}
