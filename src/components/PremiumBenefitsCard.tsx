import Link from "next/link";
import { CheckCircle2, Crown, ShieldCheck, Sparkles, Zap } from "lucide-react";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { PREMIUM_WELCOME_BONUS_COINS } from "@/lib/avatar-shop";
import { PremiumBadge } from "./PremiumBadge";

export function PremiumBenefitsCard({
  variant = "student-home",
  isPremium = false,
}: {
  variant?: "student-home" | "student-classes" | "public-home";
  isPremium?: boolean;
}) {
  const isCompact = variant === "student-classes";
  const isPublicHome = variant === "public-home";

  return (
    <section
      className={`relative rounded-2xl border p-4 sm:p-5 shadow-xs transition ${
        isPremium
          ? "fbu-premium-card border-2 border-amber-400"
          : "border-amber-200/90 bg-gradient-to-br from-amber-50/70 via-white to-sky-50/60"
      }`}
    >
      {isPremium && (
        <div aria-hidden="true" className="fbu-premium-sheen-layer" />
      )}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <PremiumBadge
              size={isCompact ? "xs" : "sm"}
              title={isPremium ? "Tài khoản Premium" : "Thông tin gói Premium"}
            />
            <h2
              className={
                isPublicHome
                  ? "font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
                  : "font-display text-sm font-bold text-slate-900 sm:text-base"
              }
            >
              {isPremium
                ? "Bạn đang sử dụng đặc quyền Tài khoản Premium"
                : isPublicHome
                ? "Tài khoản Thường & Premium"
                : "Quyền lợi Tài khoản Premium & Sinh viên Thường"}
            </h2>
          </div>
          {!isPublicHome && isPremium && (
            <p className="text-xs leading-relaxed text-slate-600">
              {`Bạn được ${PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt làm bài/ngày/bài, nhận diện khung vàng ánh kim và mở khóa vật phẩm Chỉ Premium đổi bằng Xu Chăm.`}
            </p>
          )}
        </div>

        {!isPublicHome && (
          <Link
            href="/profile?filter=premium#avatar-shop-section"
            className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-center text-xs font-bold transition sm:w-auto sm:py-1.5 ${
              isPremium
                ? "fbu-premium-btn font-extrabold"
                : "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isPremium ? "Cửa hàng Chỉ Premium" : "Xem vật phẩm Chỉ Premium"}
            </span>
          </Link>
        )}
      </div>

      <div
        className={`relative z-10 mt-3 grid gap-3 ${
          isCompact ? "sm:grid-cols-2" : "md:grid-cols-2"
        }`}
      >
        {/* Cột Sinh viên Thường */}
        <div
          className={`flex h-full flex-col justify-between rounded-xl border p-3 sm:p-3.5 ${
            !isPremium
              ? "border-blue-300 bg-white/95 ring-1 ring-blue-100"
              : "border-slate-200 bg-white/95"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 font-display font-bold text-slate-800 ${
                isPublicHome ? "text-sm" : "text-xs"
              }`}
            >
              <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
              Sinh viên Thường
            </span>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800 whitespace-nowrap">
              {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài
            </span>
          </div>
          {isPublicHome ? (
            <ul className="mt-1.5 space-y-1 text-xs text-slate-500">
              <li>
                • <strong className="text-slate-900">{STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài</strong> (reset 00:00 giờ VN).
              </li>
              <li>• Học đủ 100% tài liệu, bài ôn và đề kiểm tra.</li>
            </ul>
          ) : (
            <ul className="mt-1.5 space-y-1 text-[11px] sm:text-xs leading-relaxed text-slate-600">
              <li>
                •{" "}
                <strong className="text-slate-900">
                  {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày cho mỗi bài
                </strong>{" "}
                (tự reset 00:00 giờ Việt Nam).
              </li>
              <li>
                • Học đủ 100% tài liệu, bài ôn &amp; đề kiểm tra — không khóa nội
                dung học.
              </li>
              {!isCompact && (
                <li>
                  • Có thể xem &amp; mặc thử vật phẩm{" "}
                  <strong className="text-amber-800">Chỉ Premium</strong> trong Cửa
                  hàng nhân vật.
                </li>
              )}
            </ul>
          )}
        </div>

        {/* Cột Sinh viên Premium */}
        <div
          className={`flex h-full flex-col justify-between rounded-xl border p-3 sm:p-3.5 ${
            isPremium
              ? "border-amber-300 bg-white/95 ring-1 ring-amber-200/80"
              : "border-amber-300/90 bg-white/95"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 font-display font-bold text-amber-900 ${
                isPublicHome ? "text-sm" : "text-xs"
              }`}
            >
              <Crown className="h-4 w-4 text-amber-600 shrink-0" />
              Tài khoản Premium
            </span>
            <span className="fbu-premium-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
              <Zap className="h-3 w-3 shrink-0" />
              {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài
            </span>
          </div>
          {isPublicHome ? (
            <ul className="mt-1.5 space-y-1 text-xs text-slate-500">
              <li>
                • <strong className="text-amber-900">{PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài</strong> (hơn 6 lần thường), tự tráo câu &amp; đáp án A/B/C/D.
              </li>
              <li>
                • Ôn riêng câu sai (10/20/30 câu), biệt danh màu/hiệu ứng, pet đội vương miện, khung mùa &amp; tặng{" "}
                <strong className="text-slate-900">
                  {PREMIUM_WELCOME_BONUS_COINS.toLocaleString("vi-VN")} Xu Chăm
                </strong>{" "}
                (khi lên Premium vĩnh viễn).
              </li>
            </ul>
          ) : (
            <ul className="mt-1.5 space-y-1 text-[11px] sm:text-xs leading-relaxed text-slate-700">
              <li>
                •{" "}
                <strong className="text-amber-900">
                  {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày cho mỗi bài
                </strong>{" "}
                (hơn 6 lần thường, tự reset 00:00 giờ VN).
              </li>
              <li>
                • <strong>Tráo câu hỏi &amp; đáp án A/B/C/D</strong>, lưu chế độ tráo yêu thích, về thứ tự gốc, ôn riêng câu sai &amp; tạo vòng ôn nhanh 10/20/30 câu.
              </li>
              <li>
                • <strong>Biệt danh màu/lấp lánh/biểu tượng</strong> (đổi 1 lần/ngày), khung avatar theo mùa, hiệu ứng tên, pet đội vương miện &amp; thống kê tiến bộ nâng cao.
              </li>
              <li>
                • <strong>Tặng ngay {PREMIUM_WELCOME_BONUS_COINS.toLocaleString("vi-VN")} Xu Chăm</strong> khi lên
                Premium vĩnh viễn (1 lần; gói theo ngày không kèm Xu) để đổi phụ kiện{" "}
                <strong className="text-amber-900">Chỉ Premium</strong> (không
                cộng Điểm Chăm hay điểm thi).
              </li>
            </ul>
          )}
        </div>
      </div>

      {isPublicHome && (
        <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>
            Công bằng học tập: không cộng điểm thi, không khóa nội dung học.
          </span>
        </div>
      )}
    </section>
  );
}
