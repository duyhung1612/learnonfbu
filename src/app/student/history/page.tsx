import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { requireRole } from "@/lib/auth/session";
import { finalizeAttempt } from "@/lib/attempt-service";
import { formatDuration } from "@/lib/grading";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function StudentHistoryPage() {
  const user = await requireRole(["STUDENT"]);

  const rawAttempts = await prisma.attempt.findMany({
    where: { studentId: user.id },
    orderBy: { startedAt: "desc" },
    include: {
      exam: { select: { id: true, title: true, subject: true } },
    },
  });

  const now = new Date();
  const attempts = await Promise.all(
    rawAttempts.map(async (att) => {
      if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
        const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
        return fin ? { ...att, ...fin } : att;
      }
      return att;
    })
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Lịch sử bài đã làm của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi tất cả các lượt ôn tập và kiểm tra bạn đã thực hiện.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Bài kiểm tra</th>
                <th className="py-2.5 pr-4">Lần làm</th>
                <th className="py-2.5 pr-4">Thời gian bắt đầu</th>
                <th className="py-2.5 pr-4">Thời gian làm</th>
                <th className="py-2.5 pr-4">Đúng</th>
                <th className="py-2.5 pr-4">Điểm</th>
                <th className="py-2.5 text-right">Xem lại</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attempts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Bạn chưa làm bài kiểm tra nào.
                  </td>
                </tr>
              ) : (
                attempts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">
                        {a.exam.title}
                      </div>
                      <div className="text-xs text-slate-500">{a.exam.subject}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs">Lần {a.attemptNumber}</td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {new Date(a.startedAt).toLocaleString("vi-VN")}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {a.durationSeconds !== null
                        ? formatDuration(a.durationSeconds)
                        : "Đang làm"}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {a.correctCount !== null
                        ? `${a.correctCount}/${a.totalQuestions}`
                        : "—"}
                    </td>
                    <td className="py-3 pr-4 font-bold text-blue-700">
                      {a.score !== null ? `${a.score}/10` : "—"}
                    </td>
                    <td className="py-3 text-right">
                      {a.status === "IN_PROGRESS" ? (
                        <Link
                          href={`/student/attempts/${a.id}`}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Làm tiếp
                        </Link>
                      ) : (
                        <Link
                          href={`/student/attempts/${a.id}/result`}
                          className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Xem kết quả
                        </Link>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
