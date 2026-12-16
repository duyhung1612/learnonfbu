import { requireRole } from "@/lib/auth/session";
import { loadAdminPresenceSnapshot } from "@/lib/presence";
import { Navbar } from "@/components/Navbar";
import { PageFadeIn } from "@/components/MotionPrimitives";
import { AdminOnlineClient } from "@/components/AdminOnlineClient";

export const dynamic = "force-dynamic";

export default async function AdminOnlinePage() {
  const user = await requireRole(["ADMIN"]);
  const initialData = await loadAdminPresenceSnapshot({
    role: "STUDENT",
    status: "all",
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <PageFadeIn>
          <AdminOnlineClient initialData={initialData} />
        </PageFadeIn>
      </main>
    </div>
  );
}
