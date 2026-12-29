import { Download, FileSpreadsheet, FileText, Presentation } from "lucide-react";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Hướng dẫn định dạng file mẫu",
  description:
    "Hướng dẫn tách loại file trên Learn on FBU: Word/PDF dùng cho bộ câu hỏi tạo đề thi; PowerPoint (.pptx) dùng cho bài giảng xem slide; Excel (.xlsx) dùng cho bài thực hành xem bảng tính.",
  canonicalPath: "/guide",
  keywords: [
    "hướng dẫn tải đề Learn on FBU",
    "mẫu file đề Word Excel PDF",
    "tạo đề thi tiếng Anh FBU",
  ],
});

export default async function GuidePage() {
  return (
    <div className="flex-1 flex flex-col bg-slate-50">

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">
            Hướng dẫn định dạng file mẫu — Learn on FBU
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Hệ thống tách rõ 3 loại file khi tải lên:{" "}
            <strong className="text-slate-900">Word (.docx) &amp; PDF (.pdf có chữ thật)</strong>{" "}
            chỉ dùng để tạo <strong>bộ câu hỏi / đề làm bài</strong> (tối đa 4 MB, 500 câu hỏi/file);{" "}
            <strong className="text-slate-900">PowerPoint (.pptx)</strong> chỉ dùng đăng{" "}
            <strong>bài giảng xem slide</strong>;{" "}
            <strong className="text-slate-900">Excel (.xlsx)</strong> chỉ dùng đăng{" "}
            <strong>bài thực hành xem bảng tính</strong> (sinh viên không làm bài trên PowerPoint/Excel và không tải file gốc).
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
                    Bộ câu hỏi: Câu 1:, A/B/C/D, Đáp án đúng, Giải thích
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
                    Bộ câu hỏi PDF có lớp chữ thật (không phải báo cáo mẫu)
                  </div>
                </div>
              </div>
              <Download className="h-4 w-4 text-red-700" />
            </a>
          </div>

          <div className="mt-8 space-y-6">
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-bold text-slate-900">
                1. Mẫu MỘT file chung chứa đủ 5 phần (Word .docx / PDF .pdf)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Giảng viên chỉ cần upload <strong>1 file duy nhất</strong> chứa đủ{" "}
                <strong>5 phần</strong>: <code>PART 1. MULTIPLE CHOICE</code>,{" "}
                <code>PART 2. ESSAY</code>, <code>PART 3. LISTENING</code>,{" "}
                <code>PART 4. MATCHING</code>, <code>PART 5. READING</code> (hoặc
                tiêu đề tiếng Việt <code>PHẦN BÀI ĐỌC</code> /{" "}
                <code>PHẦN TỰ LUẬN</code>... tương ứng). Hoặc nếu file chưa ghi tiêu đề từng phần, giảng viên có thể tải file lên ở <strong>Bước 1</strong> rồi tích chọn khoảng câu (vd <code>1–100 Trắc nghiệm</code>, <code>101–150 Tự luận</code>, <code>151–200 Nghe</code>, <code>201–230 Bài đọc</code>...) ở <strong>Bước 2</strong> để web tự chuẩn hóa và kiểm tra dữ liệu.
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
Giải thích: Đoạn văn nêu rõ công cụ AI giúp sinh viên luyện đọc hiểu mỗi ngày theo tốc độ riêng.`}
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
                  <strong>5. Nối (MATCHING):</strong> Bắt buộc tối thiểu 2 cặp nối trái–phải, không ô nào trống và các định nghĩa cột phải không trùng nhau; sinh viên phải nối đủ các cặp mới được nộp bài.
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

            <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-5">
              <div className="flex items-center gap-2">
                <Presentation className="h-5 w-5 text-amber-700" />
                <h2 className="text-base font-bold text-slate-900">
                  2. Bài giảng PowerPoint (.pptx) — chỉ dùng để xem slide
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                Chọn mục <strong>Bài giảng PowerPoint</strong> trong trang Upload để đăng tải file <code>.pptx</code> (tối đa 15 MB, 150 slide). Hệ thống chuyển đổi một lần khi upload để sinh viên xem từng slide, chuyển slide và phóng to trực tiếp trên web, có ghi nhận lượt xem &amp; thời lượng xem thực và chặn tải/copy/in.
              </p>
            </section>

            <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
                <h2 className="text-base font-bold text-slate-900">
                  3. Bài thực hành Excel (.xlsx) — chỉ dùng để xem bảng tính
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                Chọn mục <strong>Bài thực hành Excel</strong> trong trang Upload để đăng tải file <code>.xlsx</code> (tối đa 15 MB, 30 sheet). Sinh viên trong lớp xem từng sheet, cuộn bảng và phóng to trực tiếp trên web mà không tải file gốc; giảng viên/Admin vẫn tải file gốc và xuất Excel danh sách chưa xem.
              </p>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
