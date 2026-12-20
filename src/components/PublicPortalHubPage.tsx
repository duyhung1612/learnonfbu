import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  LogIn,
  UserPlus,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import { getCachedHomePublicData } from "@/lib/home-public-data";
import { HomeClassesSection } from "@/components/HomeClassesSection";

export type PortalHubKind = "ket-qua" | "thi-thu" | "kho-de";

const PORTAL_HUB_COPY: Record<
  PortalHubKind,
  {
    badge: string;
    title: string;
    description: string;
    loginCta: string;
    loginNext: string;
    sectionTitle: string;
    sectionSubtitle: string;
    highlights: Array<{ title: string; desc: string }>;
  }
> = {
  "ket-qua": {
    badge: "Kết quả & Lịch sử làm bài",
    title: "Tra cứu điểm số, bài đã nộp và thống kê tiến độ",
    description:
      "Đăng nhập tài khoản Learn on FBU để xem toàn bộ lịch sử bài làm, điểm từng phần (trắc nghiệm, tự luận, nghe, nối, đọc), thời gian làm từng câu và nhận xét của giảng viên.",
    loginCta: "Đăng nhập để xem kết quả",
    loginNext: "/student/history",
    sectionTitle: "Các lớp học phần & Đề ôn hiện có",
    sectionSubtitle:
      "Chọn lớp bên dưới để xem danh sách đề kiểm tra và gửi yêu cầu đăng ký vào lớp miễn phí (chờ duyệt).",
    highlights: [
      {
        title: "Chấm điểm tức thì",
        desc: "Trắc nghiệm, đọc hiểu, nghe và nối từ được chấm ngay sau khi nộp bài.",
      },
      {
        title: "Theo dõi tự luận rõ ràng",
        desc: "Hiển thị tách biệt trạng thái chưa chốt tự luận và điểm chính thức sau khi giảng viên chấm.",
      },
      {
        title: "Lịch sử & xếp hạng minh bạch",
        desc: "Lưu đủ các lần làm bài, thống kê điểm trung bình, chuỗi ngày học và Bảng Phong Thần.",
      },
    ],
  },
  "thi-thu": {
    badge: "Thi thử & Luyện đề trực tuyến",
    title: "Luyện tập bài thi tiếng Anh FBU đầy đủ 5 dạng bài",
    description:
      "Thực hành trắc nghiệm, tự luận, nghe, nối và đọc hiểu ngay trên trình duyệt với đồng hồ đếm giờ, tự động lưu bài làm và chấm điểm tức thì.",
    loginCta: "Đăng nhập để vào phòng thi thử",
    loginNext: "/student",
    sectionTitle: "Các lớp học phần đang mở thi thử",
    sectionSubtitle:
      "Bấm vào từng lớp để xem danh sách đề thi thử, tài liệu ôn tập và gửi yêu cầu vào lớp miễn phí (chờ duyệt).",
    highlights: [
      {
        title: "Đủ 5 dạng bài tiếng Anh",
        desc: "Trắc nghiệm, tự luận, nghe, nối từ và đọc hiểu bám sát học phần FBU.",
      },
      {
        title: "Tự động lưu đáp án",
        desc: "Tự lưu liên tục trong quá trình làm bài và tự nộp an toàn khi hết giờ.",
      },
      {
        title: "Xem đáp án & ôn lỗi sai",
        desc: "Xem chi tiết câu đúng/sai, giải thích và lưu câu sai vào mục ôn tập chống quên.",
      },
    ],
  },
  "kho-de": {
    badge: "Kho đề & Tài liệu học phần FBU",
    title: "Kho đề ôn tiếng Anh và tài liệu theo từng lớp học phần",
    description:
      "Tổng hợp đề ôn tập, đề kiểm tra và tài liệu học tập của các lớp tiếng Anh FBU đang mở. Bấm trực tiếp vào từng lớp để xem danh sách bài tập và vào lớp.",
    loginCta: "Đăng nhập vào kho đề của bạn",
    loginNext: "/student",
    sectionTitle: "Danh mục lớp học & Kho đề đang mở",
    sectionSubtitle:
      "Bấm vào từng lớp để xem chi tiết tài liệu, đề ôn tập và gửi yêu cầu đăng ký vào lớp (chờ duyệt).",
    highlights: [
      {
        title: "Phân loại rõ theo từng lớp",
        desc: "Tiếng Anh 1, 2, 3, Tiếng Anh chuyên ngành và các lớp ôn tập mở đợt này.",
      },
      {
        title: "Tài liệu & đề ôn đi kèm",
        desc: "Xem danh sách bài tập, cấu trúc phần thi và số câu trước khi vào làm.",
      },
      {
        title: "Miễn phí ôn luyện mỗi ngày",
        desc: "Tài khoản Thường có 5 lượt/ngày/bài, Premium có 20 lượt/ngày/bài.",
      },
    ],
  },
};

export async function PublicPortalHubPage({ kind }: { kind: PortalHubKind }) {
  const user = await getCurrentUser();

  if (user) {
    if (kind === "ket-qua") {
      if (user.role === "STUDENT") {
        redirect("/student/history");
      }
      redirect("/teacher/submissions");
    }
    if (user.role === "STUDENT") {
      redirect("/student");
    }
    if (user.role === "ADMIN") {
      redirect("/admin/exams");
    }
    redirect("/teacher/exams");
  }

  const [publicData, settings] = await Promise.all([
    getCachedHomePublicData(),
    getAppSettings(),
  ]);

  const copy = PORTAL_HUB_COPY[kind];
  const Icon =
    kind === "ket-qua"
      ? ClipboardCheck
      : kind === "thi-thu"
      ? Award
      : BookOpen;

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-8">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-8 shadow-sm">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                <Icon className="h-3.5 w-3.5" />
                <span>{copy.badge}</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {copy.title}
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">
                {copy.description}
              </p>
            </div>

            <div className="grid w-full grid-cols-1 gap-2 shrink-0 sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
              <Link
                href={`/login?next=${encodeURIComponent(copy.loginNext)}`}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-center text-xs sm:text-sm font-semibold text-white shadow-xs transition hover:bg-blue-800"
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>{copy.loginCta}</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-center text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>Đăng ký miễn phí</span>
              </Link>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {copy.highlights.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
              >
                <div className="text-xs font-bold text-slate-900">
                  {item.title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-4 text-xs sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            <span className="col-span-3 font-medium text-slate-500 sm:col-span-1">Đi nhanh:</span>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center font-semibold text-slate-700 hover:bg-slate-50 sm:px-2.5 sm:py-1"
            >
              <GraduationCap className="h-3.5 w-3.5 shrink-0 text-blue-700" />
              <span>Trang chủ</span>
            </Link>
            {kind !== "kho-de" && (
              <Link
                href="/kho-de"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center font-semibold text-slate-700 hover:bg-slate-50 sm:px-2.5 sm:py-1"
              >
                <span>Kho đề</span>
                <ArrowRight className="h-3 w-3 shrink-0" />
              </Link>
            )}
            {kind !== "thi-thu" && (
              <Link
                href="/thi-thu"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center font-semibold text-slate-700 hover:bg-slate-50 sm:px-2.5 sm:py-1"
              >
                <span>Thi thử</span>
                <ArrowRight className="h-3 w-3 shrink-0" />
              </Link>
            )}
            {kind !== "ket-qua" && (
              <Link
                href="/ket-qua"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center font-semibold text-slate-700 hover:bg-slate-50 sm:px-2.5 sm:py-1"
              >
                <span>Kết quả</span>
                <ArrowRight className="h-3 w-3 shrink-0" />
              </Link>
            )}
          </div>
        </section>

        <HomeClassesSection
          classes={publicData.classes}
          activeBatch={publicData.activeBatch}
          globalCardTheme={settings.classCardThemeGlobal ?? publicData.globalCardTheme}
          prefillBuyer={null}
          sectionTitle={copy.sectionTitle}
          sectionSubtitle={copy.sectionSubtitle}
          supportContact={{
            messengerUrl: settings.supportMessengerUrl,
            zaloPhone: settings.supportZaloPhone,
            bankInfo: settings.supportBankInfo,
          }}
        />
      </main>

      <footer className="mt-auto border-t border-slate-200 bg-white px-4 pt-3 pb-16 sm:py-3 text-center text-xs text-slate-500 leading-relaxed">
        Tạo bởi Nguyễn Duy Hưng, Viện Công nghệ thông tin, FBU.
      </footer>
    </div>
  );
}
