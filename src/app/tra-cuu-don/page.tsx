import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAppSettings } from "@/lib/app-settings";
import { buildPageMetadata } from "@/lib/seo";
import { OrderLookupClient } from "@/components/OrderLookupClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Tra cứu đơn hàng & trạng thái lớp",
  description:
    "Kiểm tra trạng thái đơn đăng ký lớp TOEIC 30.000đ hoặc đơn mua học phần trên Learn on FBU. Thông tin cá nhân luôn được che bảo mật.",
  canonicalPath: "/tra-cuu-don",
  noIndex: true,
});

export default async function OrderLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ orderCode?: string; token?: string }>;
}) {
  const [params, settings] = await Promise.all([
    searchParams,
    getAppSettings(),
  ]);

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-8 pb-24 sm:px-6 space-y-6">
        <div className="space-y-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Về trang chủ</span>
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Tra cứu mã đơn hàng
          </h1>
          <p className="text-sm text-slate-600">
            Kiểm tra trạng thái chờ thanh toán, đã thanh toán, đã vào lớp hoặc lỗi cần liên hệ CSKH. Mọi thông tin cá nhân đều được che bảo mật.
          </p>
        </div>

        <OrderLookupClient
          initialOrderCode={(params.orderCode || "").trim().toUpperCase()}
          initialToken={(params.token || "").trim()}
          defaultZaloPhone={settings.supportZaloPhone}
          defaultMessengerUrl={settings.supportMessengerUrl}
        />
      </main>
    </div>
  );
}
