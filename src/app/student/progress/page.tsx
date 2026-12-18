import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { buildStudentProgressSummary } from "@/lib/gamification";
import { Navbar } from "@/components/Navbar";
import { StudentProgressClient } from "@/components/StudentProgressClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tiến độ & Nhiệm vụ học tập",
  description: "Theo dõi Điểm Chăm, chuỗi ngày học và lịch sử tiến bộ trên Learn on FBU.",
  canonicalPath: "/student/progress",
  noIndex: true,
});

export default async function StudentProgressPage() {
  const user = await requireRole(["STUDENT"]);
  const summary = await buildStudentProgressSummary(user.id);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tiến độ học tập &amp; Cây Tri Thức
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi sự phát triển của Cây Tri Thức, chuỗi ngày học liên tiếp, biểu đồ hoạt động 16 tuần và tỉ lệ ghi nhớ 7 ngày qua.
          </p>
        </div>

        <StudentProgressClient {...summary} />
      </main>
    </div>
  );
}
