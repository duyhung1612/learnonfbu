import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { canStudentAccessLearningResource } from "@/lib/learning-resources/access";
import { StudentLearningResourceViewer } from "@/components/StudentLearningResourceViewer";
import { MobileScreenPrivacyGuard } from "@/components/MobileScreenPrivacyGuard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Xem bài giảng / bài thực hành",
  description: "Xem slide PowerPoint và bảng tính Excel trực tuyến trên Learn on FBU.",
  canonicalPath: "/student/classes",
  noIndex: true,
});

export default async function StudentLearningResourcePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireRole(["STUDENT"]);
  const { id } = await params;

  const access = await canStudentAccessLearningResource({
    studentId: user.id,
    resourceId: id,
  });

  if (!access.allowed) {
    if (access.statusCode === 404) {
      notFound();
    }
    if (access.resource && !access.resource.isOpen) {
      return (
        <div className="flex-1 bg-slate-50 px-4 py-10">
          <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Tài liệu đang tạm đóng
            </h1>
            <p className="text-sm text-slate-600">{access.reason}</p>
            <Link
              href={`/student/classes?classId=${encodeURIComponent(access.resource.classId)}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Quay lại lớp {access.resource.class.code}</span>
            </Link>
          </div>
        </div>
      );
    }
    redirect("/forbidden");
  }

  const r = access.resource!;
  return (
    <div className="flex-1 bg-slate-50">
      <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-24 sm:px-6">
        <div data-protected-print="true">
          <StudentLearningResourceViewer
            resource={{
              id: r.id,
              classId: r.classId,
              classCode: r.class.code,
              className: r.class.name,
              kind: r.kind,
              title: r.title,
              chapter: r.chapter,
              description: r.description,
              maxViews: r.maxViews,
              maxViewDurationMinutes: r.maxViewDurationMinutes,
              renderedItemCount: r.renderedItemCount,
            }}
            studentName={user.fullName}
            studentUsername={user.username}
          />
        </div>
      </main>
      <MobileScreenPrivacyGuard mode="exam" />
    </div>
  );
}
