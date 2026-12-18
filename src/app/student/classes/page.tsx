import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { getAppSettings } from "@/lib/app-settings";
import { getCachedHomePublicData } from "@/lib/home-public-data";
import { loadStudentClassesAndExams } from "@/lib/student-exams-data";
import { StudentClassesClient } from "@/components/StudentClassesClient";
import { HomeClassesSection } from "@/components/HomeClassesSection";
import { PremiumBadge } from "@/components/PremiumBadge";
import { PremiumBenefitsCard } from "@/components/PremiumBenefitsCard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Lớp học của tôi",
  description: "Xem lớp học phần đã tham gia, tài liệu và khóa học mở trên Learn on FBU.",
  canonicalPath: "/student/classes",
  noIndex: true,
});

export default async function StudentClassesPage() {
  const user = await requireRole(["STUDENT"]);
  const [{ classes, exams }, publicData, settings] = await Promise.all([
    loadStudentClassesAndExams({
      studentId: user.id,
      isPremium: user.isPremium,
    }),
    getCachedHomePublicData(),
    getAppSettings(),
  ]);

  const enrolledIds = new Set(classes.map((c) => c.classId));
  const openToPurchaseClasses = publicData.classes.filter(
    (c) =>
      !enrolledIds.has(c.id) &&
      c.isOpen &&
      (c.materials.length > 0 || c.examPreviews.length > 0)
  );

  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <StudentClassesClient
        classes={classes}
        exams={exams}
        headerSection={
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-slate-900">
                    Lớp học của tôi
                  </h1>
                  {user.isPremium && <PremiumBadge size="sm" />}
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  Theo dõi toàn bộ bài kiểm tra, bài ôn tập theo lớp, bài phải làm
                  ngay, bài sắp mở và bảng điểm từng bạn trong lớp.
                </p>
              </div>
              <Link
                href="/student"
                className="inline-flex min-h-[38px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:w-auto"
              >
                Xem tất cả bài kiểm tra →
              </Link>
            </div>

            <PremiumBenefitsCard
              variant="student-classes"
              isPremium={user.isPremium}
            />
          </div>
        }
        purchaseSection={
          openToPurchaseClasses.length > 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
              <HomeClassesSection
                classes={openToPurchaseClasses}
                activeBatch={publicData.activeBatch}
                globalCardTheme={settings.classCardThemeGlobal ?? publicData.globalCardTheme}
                prefillBuyer={{
                  username: user.username,
                  fullName: user.fullName,
                  studentCode: user.username,
                  email: user.email ?? null,
                }}
                supportContact={{
                  messengerUrl: settings.supportMessengerUrl,
                  zaloPhone: settings.supportZaloPhone,
                  bankInfo: settings.supportBankInfo,
                }}
                sectionTitle="Đăng ký mua gói / Xin vào thêm lớp học phần"
                sectionSubtitle="Chọn lớp muốn học để xem giá, danh sách tài liệu/đề bên trong và gửi xác nhận chuyển khoản hoặc nhắn CSKH (Messenger · Zalo) để được duyệt vào lớp ngay."
              />
            </div>
          ) : null
        }
      />
    </div>
  );
}
