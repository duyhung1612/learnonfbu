import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { AdminToeicOrdersClient } from "@/components/AdminToeicOrdersClient";
import { AdminToeicPromoEmailCard } from "@/components/AdminToeicPromoEmailCard";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Đơn lớp TOEIC (30.000đ)",
  description:
    "Quản lý, đối soát SePay, trạng thái Gmail và duyệt tay dự phòng cho các đơn đăng ký lớp TOEIC qua Google Form.",
  canonicalPath: "/admin/toeic-orders",
  noIndex: true,
});

export default async function AdminToeicOrdersPage() {
  await requireRole(["ADMIN"]);

  const promoLogs = await prisma.emailNotificationLog
    .findMany({
      where: {
        dedupKey: { startsWith: "promo_toeic_k12_202612:" },
        status: { in: ["SENT", "PERMANENT_FAILURE"] },
      },
      select: { toEmail: true, status: true },
    })
    .catch(() => []);

  const initialSentEmails = promoLogs
    .filter((r) => r.status === "SENT")
    .map((r) => r.toEmail);
  const initialPermanentFailedEmails = promoLogs
    .filter((r) => r.status === "PERMANENT_FAILURE")
    .map((r) => r.toEmail);

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-28 sm:px-6 sm:pb-24 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">
            Đơn đăng ký lớp TOEIC (30.000đ)
          </h1>
          <p className="text-sm text-slate-600">
            Theo dõi luồng Google Form TOEIC + SePay tự động đối soát. MSV/Gmail mặc định được che; giáo viên không xem được mục này.
          </p>
        </div>

        <AdminToeicOrdersClient />

        <AdminToeicPromoEmailCard
          initialSentEmails={initialSentEmails}
          initialPermanentFailedEmails={initialPermanentFailedEmails}
        />
      </main>
    </div>
  );
}
