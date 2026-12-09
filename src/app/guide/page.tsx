import { Download, FileSpreadsheet, FileText, Presentation } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { Navbar } from "@/components/Navbar";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Hướng dẫn định dạng file mẫu",
  description:
    "Hướng dẫn chuẩn hóa file Word, Excel, PDF, PowerPoint và tải bộ mẫu đề thi tiếng Anh chuẩn 5 phần trên hệ thống Learn on FBU.",
  canonicalPath: "/guide",
  keywords: [
    "hướng dẫn tải đề Learn on FBU",
    "mẫu file đề Word Excel PDF",
    "tạo đề thi tiếng Anh FBU",
  ],
});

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
            các mẫu chuẩn 5 phần bên dưới (hoặc dùng Bước 2 duyệt &amp; gán loại
            nhanh theo khoảng số câu). Giới hạn hiện tại:{" "}
            <strong className="text-slate-900">tối đa 4 MB/file</strong> và{" "}
            <strong className="text-slate-900">500 câu hỏi/file</strong>.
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
                1. Mẫu MỘT file chung chứa đủ 5 phần (Word .docx / PDF .pdf)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Giáo viên chỉ cần upload <strong>1 file duy nhất</strong> chứa đủ{" "}
                <strong>5 phần</strong>: <code>PART 1. MULTIPLE CHOICE</code>,{" "}
                <code>PART 2. ESSAY</code>, <code>PART 3. LISTENING</code>,{" "}
                <code>PART 4. MATCHING</code>, <code>PART 5. READING</code> (hoặc
                tiêu đề tiếng Việt <code>PHẦN BÀI ĐỌC</code> /{" "}
                <code>PHẦN TỰ LUẬN</code>... tương ứng). Hoặc nếu file chưa ghi tiêu đề từng phần, giáo viên có thể tải file lên ở <strong>Bước 1</strong> rồi tích chọn khoảng câu (vd <code>1–100 Trắc nghiệm</code>, <code>101–150 Tự luận</code>, <code>151–200 Nghe</code>, <code>201–230 Bài đọc</code>...) ở <strong>Bước 2</strong> để web tự chuẩn hóa và kiểm tra dữ liệu.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800">
{`PART 1. MULTIPLE CHOICE
Câu 1: What is the synonym of "happy"?
A. Sad
B. Joyful
C. Angry
D. Tired
Đáp án đúng: B
Giải thích: "Joyful" có nghĩa là vui vẻ, đồng nghĩa với "happy".

PART 2. ESSAY
a. English -> Vietnamese
Câu 2: Learning English every day helps us communicate better.
Đáp án mẫu: Việc học tiếng Anh mỗi ngày giúp chúng ta giao tiếp tốt hơn.
Đáp án chấp nhận: Học tiếng Anh mỗi ngày giúp chúng ta giao tiếp tốt hơn | Học tiếng Anh hằng ngày giúp giao tiếp tốt hơn
Giải thích: Cụm "every day" = mỗi ngày; "communicate better" = giao tiếp tốt hơn.

b. Vietnamese -> English
Câu 3: Cô ấy đã học tiếng Anh được năm năm rồi.
Gợi ý: Viết lại hoàn chỉnh dùng thì hiện tại hoàn thành (learn / for).
Đáp án mẫu: She has learned English for five years.
Đáp án chấp nhận: She has learnt English for 5 years. | She has been learning English for five years.

PART 3. LISTENING
Câu 4: What does the speaker plan to do tomorrow?
A. Go swimming   B. Visit his aunt   C. Study English   D. Stay home
Đáp án đúng: C
Giải thích: (Upload file mp3/wav/m4a ở Bước 3 sau khi duyệt phần)

PART 4. MATCHING
Match each term with the correct definition.
1. milestone
2. website architecture
3. versatile
A. can be used in many different ways.
B. a very important stage or event in the development of something.
C. the way you classify, structure, and interlink content on your site.
Đáp án: 1–B; 2–C; 3–A.

PART 5. READING
[Đoạn văn]: Artificial intelligence tools allow students to practice reading comprehension every day at their own pace.
Câu 5: What does the passage say about AI tools?
A. They replace all classrooms.
B. They help students practice reading every day.
C. They only teach mathematics.
D. They slow down learning.
Đáp án đúng: B
Giải thích: Đoạn văn nêu rõ công cụ AI giúp học sinh luyện đọc hiểu mỗi ngày theo tốc độ riêng.`}
              </pre>
            </section>

            <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                Quy định dữ liệu đầu vào đối với 5 phần trên Learn on FBU
              </h2>
              <ul className="list-disc pl-5 text-xs leading-relaxed text-slate-700 space-y-1">
                <li>
                  <strong>1. Trắc nghiệm (MULTIPLE_CHOICE):</strong> Bắt buộc có nội dung câu hỏi, 2–4 lựa chọn A/B/C/D có chữ và đúng 1 đáp án đúng (<code>Đáp án đúng: A/B/C/D</code>).
                </li>
                <li>
                  <strong>2. Bài đọc (READING):</strong> Khai báo mục <code>PART 5. READING</code> / <code>PHẦN BÀI ĐỌC</code> (hoặc phân loại Bài đọc ở Bước 2). Có thể đặt <code>[Đoạn văn]: ...</code> phía trên nhóm câu hỏi đọc hiểu (hệ thống tự gắn đoạn văn cho các câu liên tiếp), kèm câu hỏi, 2–4 lựa chọn A/B/C/D và 1 đáp án đúng.
                </li>
                <li>
                  <strong>3. Nghe (LISTENING):</strong> Gồm câu hỏi, 2–4 lựa chọn A/B/C/D, đáp án đúng (hoặc ảnh Picture Description không bắt buộc chữ A/B/C/D) và bắt buộc gắn file âm thanh (<code>.mp3/.wav/.m4a</code>) ở Bước 3; giới hạn tối đa 2 lượt nghe/audio.
                </li>
                <li>
                  <strong>4. Tự luận (ESSAY):</strong> Bắt buộc có nội dung đề bài, dạng bài (<code>EN_TO_VI</code>, <code>VI_TO_EN</code> hoặc <code>SENTENCE_REWRITE</code>) và <code>Đáp án mẫu</code> để web chấm sơ bộ trước khi giảng viên chốt điểm chính thức.
                </li>
                <li>
                  <strong>5. Nối (MATCHING):</strong> Bắt buộc tối thiểu 2 cặp nối trái–phải, không ô nào trống và các định nghĩa cột phải không trùng nhau; học sinh phải nối đủ các cặp mới được nộp bài.
                </li>
              </ul>
            </section>

            <section className="rounded-xl border border-blue-200 bg-blue-50/70 p-5">
              <h2 className="text-base font-bold text-slate-900">
                Thang điểm mặc định 5 phần &amp; Chỉnh điểm ở Bước 5
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                Khi đề có đủ 5 phần, hệ thống mặc định phân bổ đều chuẩn{" "}
                <strong>Trắc nghiệm 2đ · Bài đọc 2đ · Nghe 2đ · Tự luận 2đ · Matching 2đ (Tổng = 10 điểm)</strong>.
                Nếu đề có ít hơn 5 phần, hệ thống tự chia lại về tổng 10đ (vd 1 phần = 10đ). Tại{" "}
                <strong>Bước 5 khi upload đề</strong> (hoặc khi sửa đề), giảng viên có thể tự nhập điểm từng phần miễn tổng điểm bằng <strong>10</strong>.
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                2. Mẫu dành cho PowerPoint (.pptx)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Hỗ trợ cả 2 cách: (1) Chia slide tiêu đề phần (vd <code>PART 1. MULTIPLE CHOICE</code>,{" "}
                <code>PART 2. ESSAY</code>, <code>PART 3. LISTENING</code>,{" "}
                <code>PART 4. MATCHING</code>, <code>PART 5. READING</code>) xen kẽ các slide nội dung và đặt{" "}
                <code>Đáp án: ...</code> trên slide hoặc trong{" "}
                <strong>Speaker Notes</strong>; (2) Mỗi slide 1 câu hỏi A/B/C/D truyền thống.
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                3. Mẫu dành cho Excel (.xlsx / .csv)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Hỗ trợ đủ 5 phần trong cùng 1 file Excel: dùng cột <code>Phần</code>{" "}
                (Trắc nghiệm / Bài đọc / Tự luận / Nghe / Matching) kèm cột <code>Đoạn văn</code> nếu là Bài đọc, chia thành các Sheet riêng (vd sheet{" "}
                <code>Trắc nghiệm</code>, <code>Bài đọc</code>, <code>Tự luận</code>, <code>Nghe</code>,{" "}
                <code>Matching</code> với cột <code>Từ</code> – <code>Định nghĩa</code>), hoặc đặt các dòng bảng 7 cột trắc nghiệm truyền thống:
              </p>
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Câu hỏi *</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">A *</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">B *</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">C</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">D</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Đáp án đúng *</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Giải thích</th>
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
