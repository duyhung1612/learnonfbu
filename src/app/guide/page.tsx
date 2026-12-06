import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const user = await getCurrentUser();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar user={user} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">
            Hướng dẫn định dạng file mẫu — Learn on FBU
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Để hệ thống đọc chính xác toàn bộ câu hỏi, đáp án đúng và phần giải
            thích ngay trong 1 lần upload, vui lòng trình bày tài liệu theo đúng
            các mẫu chuẩn bên dưới. Giới hạn hiện tại:{" "}
            <strong className="text-slate-900">tối đa 4 MB/file</strong> và{" "}
            <strong className="text-slate-900">200 câu hỏi/file</strong>.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <a
              href="/templates/mau-de-word.docx"
              download
              className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 p-4 hover:bg-blue-100/70"
            >
              <div className="flex items-center gap-3">
                <FileText className="h-6 w-6 text-blue-700" />
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Tải file đề mẫu Word (.docx)
                  </div>
                  <div className="text-xs text-slate-600">
                    Định dạng Câu 1:, A/B/C/D, Đáp án đúng, Giải thích
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-blue-700" />
            </a>

            <a
              href="/templates/mau-de-excel.xlsx"
              download
              className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 hover:bg-emerald-100/70"
            >
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="h-6 w-6 text-emerald-700" />
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Tải file đề mẫu Excel (.xlsx)
                  </div>
                  <div className="text-xs text-slate-600">
                    7 cột: Câu hỏi, A, B, C, D, Đáp án đúng, Giải thích
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-emerald-700" />
            </a>
          </div>

          <div className="mt-8 space-y-6">
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                1. Mẫu dành cho Word (.docx) — và PDF / PowerPoint
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Mỗi câu bắt đầu bằng <code>Câu + số:</code> hoặc{" "}
                <code>Question + số:</code>. Các lựa chọn có thể xuống dòng hoặc
                nằm trên cùng 1 dòng. Bắt buộc có dòng{" "}
                <code>Đáp án đúng: X</code>.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800">
{`Câu 1: What is the synonym of "happy"?
A. Sad
B. Joyful
C. Angry
D. Tired
Đáp án đúng: B
Giải thích: "Joyful" có nghĩa là vui vẻ, đồng nghĩa với "happy".

Câu 2: She ____ to school every day.
A. go   B. goes   C. going   D. gone
Đáp án đúng: B
Giải thích: Chủ ngữ "She" (ngôi thứ 3 số ít) dùng "goes".`}
              </pre>
            </section>

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                2. Mẫu dành cho Excel (.xlsx / .csv)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Mỗi dòng là 1 câu hỏi, giữ đúng tên các cột ở dòng đầu tiên (C và
                D có thể để trống nếu câu chỉ có 2–3 lựa chọn):
              </p>
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Câu hỏi *</th>
                      <th className="px-3 py-2 font-semibold">A *</th>
                      <th className="px-3 py-2 font-semibold">B *</th>
                      <th className="px-3 py-2 font-semibold">C</th>
                      <th className="px-3 py-2 font-semibold">D</th>
                      <th className="px-3 py-2 font-semibold">Đáp án đúng *</th>
                      <th className="px-3 py-2 font-semibold">Giải thích</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    <tr>
                      <td className="px-3 py-2">She ____ to school every day.</td>
                      <td className="px-3 py-2">go</td>
                      <td className="px-3 py-2">goes</td>
                      <td className="px-3 py-2">going</td>
                      <td className="px-3 py-2">gone</td>
                      <td className="px-3 py-2 font-bold">B</td>
                      <td className="px-3 py-2">Ngôi thứ 3 số ít dùng goes.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
