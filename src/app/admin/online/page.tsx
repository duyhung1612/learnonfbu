import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import {
  loadAdminPresenceSnapshot,
  ONLINE_WINDOW_MS,
  type AdminPresenceSnapshot,
  type PresenceRoleFilter,
  type PresenceStatusFilter,
} from "@/lib/presence";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { AdminOnlineClient } from "@/components/AdminOnlineClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Theo dõi Trực tuyến",
  description: "Theo dõi trạng thái Online/Offline theo thời gian thực.",
  canonicalPath: "/admin/online",
  noIndex: true,
});

const INITIAL_LOAD_TIMEOUT_MS = 10_000;

export default async function AdminOnlinePage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    status?: string;
    classId?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const [user, resolvedParams] = await Promise.all([
    requireRole(["ADMIN"]),
    searchParams,
  ]);
  const { prisma } = await import("@/lib/db/prisma");
  void prisma.user
    .update({
      where: { id: user.id },
      data: { lastActiveAt: new Date(), lastOfflineAt: null },
      select: { id: true },
    })
    .catch(() => null);

  const rawRole = (resolvedParams.role || "STUDENT").toUpperCase();
  const role: PresenceRoleFilter =
    rawRole === "ALL" || rawRole === "TEACHER" || rawRole === "ADMIN"
      ? rawRole
      : "STUDENT";
  const rawStatus = (resolvedParams.status || "all").toLowerCase();
  const status: PresenceStatusFilter =
    rawStatus === "online" || rawStatus === "offline" ? rawStatus : "all";
  const classId = (resolvedParams.classId || "").trim();
  const q = (resolvedParams.q || "").trim().slice(0, 100);
  const rawPage = Number(resolvedParams.page || "1");
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  let initialError = "";
  let initialData: AdminPresenceSnapshot;

  try {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error("TIMEOUT"));
      }, INITIAL_LOAD_TIMEOUT_MS);
    });
    initialData = await Promise.race([
      loadAdminPresenceSnapshot({
        role,
        status,
        classId,
        q,
        page,
        pageSize: 25,
      }),
      timeoutPromise,
    ]).finally(() => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    });
  } catch (err) {
    initialError =
      err instanceof Error && err.message === "TIMEOUT"
        ? "Tải danh sách trực tuyến mất quá lâu. Hệ thống đã mở khung trang để bạn bấm Làm mới ngay."
        : "Không thể tải dữ liệu trực tuyến lúc này. Vui lòng bấm Làm mới ngay để thử lại.";
    initialData = {
      summary: {
        totalCount: 0,
        activeCount: 0,
        pendingCount: 0,
        lockedCount: 0,
        testCount: 0,
        everActiveCount: 0,
        neverActiveCount: 0,
        onlineCount: 0,
        offlineCount: 0,
        studentOnlineCount: 0,
        filteredCount: 0,
        page: 1,
        pageSize: 25,
        totalPages: 1,
        onlineWindowSeconds: Math.round(ONLINE_WINDOW_MS / 1000),
        serverTime: new Date().toISOString(),
      },
      classes: [],
      users: [],
    };
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <PageFadeIn>
          <AdminOnlineClient
            initialData={initialData}
            initialError={initialError}
            initialRole={role}
            initialStatus={status}
            initialClassId={classId}
            initialQuery={q}
          />
        </PageFadeIn>
      </main>
    </div>
  );
}
