import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import { HomeClient } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const targetHref = user ? getHomePathForRole(user.role) : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <HomeClient targetHref={targetHref} />

      <footer className="mt-auto border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
        Learn on FBU · Hệ thống hỗ trợ ôn tập và kiểm tra tiếng Anh nội bộ
      </footer>
    </div>
  );
}
