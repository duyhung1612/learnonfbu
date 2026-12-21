import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  Headphones,
  Layers,
  Link2,
  LogIn,
  PenTool,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { getHomePublicDataWithLivePricing } from "@/lib/home-public-data";
import {
  formatMaterialPriceVnd,
  getSectionTypeViLabel,
  isFreeMaterialPrice,
} from "@/lib/class-materials";
import { extractUnitFromExamTitle } from "@/lib/student-skill-nav";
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
    highlights: Array<{ title: string; desc: string }>;
  }
> = {
  "ket-qua": {
    badge: "Kết quả & Lịch sử làm bài",
    title: "Tra cứu điểm số, bài đã nộp và thống kê tiến độ",
    description:
      "Đăng nhập tài khoản Learn on FBU để xem toàn bộ lịch sử bài làm, điểm từng phần (trắc nghiệm, tự luận, nghe, nối cặp, đọc hiểu), thời gian làm từng câu và nhận xét của giảng viên.",
    loginCta: "Đăng nhập để xem kết quả",
    loginNext: "/student/history",
    highlights: [
      {
        title: "Chấm điểm tức thì",
        desc: "Trắc nghiệm, đọc hiểu, nghe và nối cặp được chấm ngay sau khi nộp bài.",
      },
      {
        title: "Theo dõi tự luận rõ ràng",
        desc: "Hiển thị tách biệt trạng thái chờ chốt tự luận và điểm chính thức sau khi giảng viên chấm.",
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
      "Thực hành trắc nghiệm, tự luận, nghe, nối cặp và đọc hiểu ngay trên trình duyệt với đồng hồ đếm giờ, tự động lưu bài làm và chấm điểm tức thì.",
    loginCta: "Đăng nhập để vào phòng thi thử",
    loginNext: "/student",
    highlights: [
      {
        title: "Đủ 5 dạng bài tiếng Anh",
        desc: "Trắc nghiệm, tự luận, nghe, nối cặp và đọc hiểu bám sát học phần FBU.",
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
    title: "Danh mục kho đề ôn tiếng Anh và tài liệu theo lớp",
    description:
      "Tổng hợp cấu trúc đề, số lượng bài ôn tập và tình trạng tài liệu của các lớp tiếng Anh FBU đang mở công khai.",
    loginCta: "Đăng nhập vào kho đề của bạn",
    loginNext: "/student",
    highlights: [
      {
        title: "Phân loại rõ theo từng lớp",
        desc: "Tiếng Anh 1, 2, 3, Tiếng Anh chuyên ngành và các lớp ôn tập đang mở.",
      },
      {
        title: "Báo rõ tình trạng tài liệu",
        desc: "Lớp nào chưa có tài liệu riêng sẽ ghi rõ “Chưa có tài liệu”, chỉ hiện đúng số đề thật.",
      },
      {
        title: "Miễn phí ôn luyện mỗi ngày",
        desc: `Tài khoản Thường có ${STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài, Premium có ${PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài.`,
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
    getHomePublicDataWithLivePricing(),
    getAppSettings(),
  ]);

  const readyClasses = publicData.classes.filter(
    (c) => c.materials.length > 0 || c.examPreviews.length > 0
  );

  const copy = PORTAL_HUB_COPY[kind];
  const Icon =
    kind === "ket-qua"
      ? ClipboardCheck
      : kind === "thi-thu"
      ? Award
      : BookOpen;

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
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

        {kind === "kho-de" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Bảng tổng hợp Kho đề theo lớp ({readyClasses.length} lớp công khai)
                </h2>
                <p className="text-xs text-slate-500">
                  Sắp xếp đề theo Unit tăng dần; bấm vào từng lớp ở phía dưới để xem danh sách đề chi tiết.
                </p>
              </div>
              <Link
                href="/#classes-showcase"
                className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
              >
                <span>Mở danh sách thẻ lớp</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Mã &amp; Tên lớp</th>
                    <th className="px-3 py-2.5">Số bài ôn tập</th>
                    <th className="px-3 py-2.5">Dạng bài có trong lớp</th>
                    <th className="px-3 py-2.5">Tài liệu</th>
                    <th className="px-3 py-2.5">Học phí</th>
                    <th className="px-3 py-2.5 text-right">Sĩ số</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {readyClasses.map((cls) => {
                    const secSet = new Set<string>();
                    const sortedUnits = cls.examPreviews
                      .map((ex) => extractUnitFromExamTitle(ex.title)?.unitNumber)
                      .filter((n): n is number => typeof n === "number")
                      .sort((a, b) => a - b);
                    for (const ex of cls.examPreviews) {
                      for (const sec of ex.sections) {
                        secSet.add(getSectionTypeViLabel(sec.type));
                      }
                    }
                    const isFree = isFreeMaterialPrice(cls.materialPrice);
                    return (
                      <tr key={cls.id} className="hover:bg-slate-50/80">
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-900">{cls.name}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-blue-700">{cls.code}</span>
                            {sortedUnits.length >= 2 && (
                              <span>· Unit {sortedUnits[0]}–{sortedUnits[sortedUnits.length - 1]}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-800 whitespace-nowrap">
                          {cls.examPreviews.length} bài
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            {secSet.size > 0 ? (
                              Array.from(secSet).map((lbl) => (
                                <span
                                  key={lbl}
                                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700"
                                >
                                  {lbl}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {cls.materials.length > 0 ? (
                            <span className="font-semibold text-blue-700">
                              {cls.materials.length} tài liệu
                            </span>
                          ) : (
                            <span className="text-slate-500">Chưa có tài liệu</span>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                              isFree
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {formatMaterialPriceVnd(cls.materialPrice)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                          {cls.studentCount}/{cls.maxCapacity}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {kind === "thi-thu" && (
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-blue-700 shrink-0" />
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  3 chế độ làm bài trong phòng thi thử
                </h2>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  <div className="font-bold text-emerald-900">Ôn tập (Hiện đáp án ngay)</div>
                  <p className="mt-1 leading-relaxed text-emerald-800">
                    Chọn từng câu biết đúng/sai ngay lập tức kèm lời giải thích chi tiết để nhớ bài nhanh.
                  </p>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                  <div className="font-bold text-blue-900">Bài kiểm tra (Tính giờ như thi thật)</div>
                  <p className="mt-1 leading-relaxed text-blue-800">
                    Đồng hồ đếm ngược, tự lưu đáp án liên tục, nộp xong chấm điểm và mở đáp án chi tiết ngay.
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                  <div className="font-bold text-rose-900">Kiểm tra chặt (Giám sát chuyển tab)</div>
                  <p className="mt-1 leading-relaxed text-rose-800">
                    Nộp bài biết điểm ngay; đáp án và giải thích chỉ mở sau giờ đóng bài của giảng viên.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-indigo-700 shrink-0" />
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Cấu trúc 5 kỹ năng tiếng Anh FBU
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                {[
                  { icon: CheckCircle2, label: "Trắc nghiệm", desc: "Từ vựng, ngữ pháp, chọn đáp án A/B/C/D" },
                  { icon: FileText, label: "Bài đọc", desc: "Đọc đoạn văn và trả lời câu hỏi hiểu bài" },
                  { icon: Headphones, label: "Nghe", desc: "Nghe audio trực tiếp kèm giới hạn lượt phát" },
                  { icon: Link2, label: "Nối cặp", desc: "Ghép thuật ngữ và định nghĩa không trùng lặp" },
                  { icon: PenTool, label: "Tự luận", desc: "Dịch Anh-Việt, Việt-Anh và viết lại câu" },
                ].map((sk) => {
                  const SkillIcon = sk.icon;
                  return (
                    <div
                      key={sk.label}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <SkillIcon className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                        <span>{sk.label}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                        {sk.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
              <div className="pt-1">
                <Link
                  href="/#classes-showcase"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
                >
                  <span>Xem các lớp đang mở thi thử</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </section>
        )}

        {kind === "ket-qua" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                    Ví dụ bảng điểm &amp; lịch sử làm bài của sinh viên
                  </h2>
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-900">
                    Dữ liệu mẫu minh họa
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Mỗi bài đều lưu tách biệt điểm trắc nghiệm/nghe/đọc/nối cặp và trạng thái chấm tự luận của giảng viên.
                </p>
              </div>
              <Link
                href="/leaderboard"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <span>Xem Bảng Phong Thần công khai</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Mã đề mẫu</th>
                    <th className="px-3 py-2.5">Loại bài</th>
                    <th className="px-3 py-2.5">Trạng thái chấm</th>
                    <th className="px-3 py-2.5">Điểm mẫu</th>
                    <th className="px-3 py-2.5 text-right">Điểm Chăm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-3 py-3 font-mono text-slate-700">MAU-UNIT1</td>
                    <td className="px-3 py-3">
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                        Ôn tập
                      </span>
                    </td>
                    <td className="px-3 py-3 text-emerald-700 font-semibold">Tự chấm tức thì</td>
                    <td className="px-3 py-3 font-bold tabular-nums text-blue-700">8.5 / 10</td>
                    <td className="px-3 py-3 text-right font-semibold text-amber-700">+15đ</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-3 font-mono text-slate-700">MAU-KT02</td>
                    <td className="px-3 py-3">
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10.5px] font-bold text-blue-700">
                        Bài kiểm tra
                      </span>
                    </td>
                    <td className="px-3 py-3 text-amber-700 font-semibold">Chờ chốt tự luận</td>
                    <td className="px-3 py-3 font-semibold text-slate-600">Chưa chốt</td>
                    <td className="px-3 py-3 text-right font-semibold text-amber-700">+20đ</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-950">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-blue-700" />
                <span>
                  Điểm số thật và bài làm chi tiết được bảo mật riêng tư theo từng tài khoản sinh viên.
                </span>
              </span>
              <Link
                href="/login?next=%2Fstudent%2Fhistory"
                className="rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
              >
                Đăng nhập xem điểm của tôi
              </Link>
            </div>
          </section>
        )}

        {kind === "kho-de" && (
          <HomeClassesSection
            classes={publicData.classes}
            activeBatch={publicData.activeBatch}
            globalCardTheme={settings.classCardThemeGlobal ?? publicData.globalCardTheme}
            prefillBuyer={null}
            sectionTitle="Mở xem chi tiết đề từng lớp"
            sectionSubtitle="Bấm vào thân thẻ lớp hoặc nút Xem đề để xem danh sách Unit, dạng câu hỏi và đăng ký vào lớp (chờ duyệt)."
            supportContact={{
              messengerUrl: settings.supportMessengerUrl,
              zaloPhone: settings.supportZaloPhone,
              bankInfo: settings.supportBankInfo,
            }}
          />
        )}
      </main>

      <footer className="mt-auto border-t border-slate-200 bg-white px-4 pt-3 pb-16 sm:py-3 text-center text-xs text-slate-500 leading-relaxed">
        Tạo bởi Nguyễn Duy Hưng, Viện Công nghệ thông tin, FBU.
      </footer>
    </div>
  );
}
