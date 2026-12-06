import { Download, FileSpreadsheet, FileText, Presentation } from "lucide-react";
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
              href="/templates/mau-de-pdf.pdf"
              download
              className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/70 p-4 hover:bg-red-100/70"
            >
              <div className="flex items-center gap-3">
                <FileText className="h-6 w-6 text-red-700" />
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Tải file đề mẫu PDF (.pdf)
                  </div>
                  <div className="text-xs text-slate-600">
                    PDF có lớp chữ thật (không dùng bản scan ảnh)
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-red-700" />
            </a>

            <a
              href="/templates/mau-de-powerpoint.pptx"
              download
              className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 p-4 hover:bg-amber-100/70"
            >
              <div className="flex items-center gap-3">
                <Presentation className="h-6 w-6 text-amber-700" />
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Tải file đề mẫu PowerPoint (.pptx)
                  </div>
                  <div className="text-xs text-slate-600">
                    Mỗi slide = 1 câu (đáp án trên slide hoặc Notes)
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-amber-700" />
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
                1. Mẫu dành cho Word (.docx) và PDF (.pdf)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Mỗi câu bắt đầu bằng <code>Câu + số:</code> hoặc{" "}
                <code>Question + số:</code>. Các lựa chọn bắt đầu bằng{" "}
                <code>A.</code> <code>B.</code> <code>C.</code> <code>D.</code>{" "}
                (hỗ trợ cả <code>A)</code> <code>B)</code> hoặc nằm trên cùng 1
                dòng). Bắt buộc có dòng <code>Đáp án đúng: X</code>. File PDF phải
                là PDF có chữ thật xuất từ Word/Docs, không phải ảnh scan.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800">
{`[PHẦN TRẮC NGHIỆM]
Câu 1: What is the synonym of "happy"?
A. Sad
B. Joyful
C. Angry
D. Tired
Đáp án đúng: B
Giải thích: "Joyful" có nghĩa là vui vẻ, đồng nghĩa với "happy".

[PHẦN NGHE]
Câu 2: What does the speaker plan to do tomorrow?
A. Go swimming   B. Visit his aunt   C. Study English   D. Stay home
Đáp án đúng: C
Giải thích: (Upload file mp3/wav/m4a ở Bước 3 sau khi đọc file)

[PHẦN TỰ LUẬN]
a. English -> Vietnamese
Câu 3: Learning English every day helps us communicate better.
Đáp án mẫu: Việc học tiếng Anh mỗi ngày giúp chúng ta giao tiếp tốt hơn.
Đáp án chấp nhận: Học tiếng Anh mỗi ngày giúp chúng ta giao tiếp tốt hơn | Học tiếng Anh hằng ngày giúp giao tiếp tốt hơn
Giải thích: Cụm "every day" = mỗi ngày; "communicate better" = giao tiếp tốt hơn.

b. Vietnamese -> English
Câu 4: Cô ấy đã học tiếng Anh được năm năm rồi.
Gợi ý: Viết lại hoàn chỉnh dùng thì hiện tại hoàn thành (learn / for).
Đáp án mẫu: She has learned English for five years.
Đáp án chấp nhận: She has learnt English for 5 years. | She has been learning English for five years.
Giải thích: Thì hiện tại hoàn thành với "for + khoảng thời gian".

[PHẦN MATCHING]
Câu 5: Nối từ tiếng Anh ở cột trái với nghĩa tiếng Việt phù hợp:
1. library - thư viện
2. dictionary - từ điển
3. schedule - thời khóa biểu
4. assignment - bài tập được giao
Giải thích: Ghi nhớ từ vựng chủ đề học tập.`}
              </pre>
            </section>

            <section className="rounded-xl border border-blue-200 bg-blue-50/70 p-5">
              <h2 className="text-base font-bold text-slate-900">
                Thang điểm mặc định 4 phần & Chỉnh điểm ở Bước 6
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                Khi đề có đủ 4 phần, hệ thống mặc định phân bổ chuẩn{" "}
                <strong>Trắc nghiệm 4 điểm · Tự luận 2 điểm · Nghe 2 điểm · Matching 2 điểm (Tổng = 10 điểm)</strong>.
                Nếu đề chỉ có 1 phần, hệ thống mặc định thang 10 điểm cho phần đó. Tại{" "}
                <strong>Bước 6 khi upload đề</strong> (hoặc khi sửa đề), giảng viên có thể tự nhập điểm từng phần miễn tổng điểm bằng <strong>10</strong>.
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                2. Mẫu dành cho PowerPoint (.pptx)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Mỗi slide tương ứng đúng <strong>1 câu hỏi</strong>: dòng đầu của
                slide là câu hỏi, tiếp theo là các lựa chọn A/B/C/D. Dòng{" "}
                <code>Đáp án đúng: X</code> và <code>Giải thích: ...</code> có
                thể đặt trực tiếp trên slide hoặc trong phần <strong>Speaker Notes</strong>{" "}
                (nếu có ở cả 2 nơi thì ưu tiên trên slide).
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                3. Mẫu dành cho Excel (.xlsx / .csv)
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
