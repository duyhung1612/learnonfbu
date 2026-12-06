"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileUp,
  Loader2,
  Save,
  Send,
} from "lucide-react";
import { ParsedQuestion } from "@/lib/parsers/types";
import { CountUpNumber } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";
import { QuestionListEditor } from "./QuestionListEditor";
import {
  AudienceClassOption,
  AudienceStudentOption,
  ExamAudiencePicker,
} from "./ExamAudiencePicker";

export function TeacherUploadWizard({
  classes,
  allStudents,
}: {
  classes: AudienceClassOption[];
  allStudents: AudienceStudentOption[];
}) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<1 | 3 | 4 | 5>(1);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);

  const [fileMeta, setFileMeta] = useState<{
    fileName: string;
    fileType: string;
    fileSize: number;
    sourceFileKey: string;
  } | null>(null);

  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Tiếng Anh");
  const [description, setDescription] = useState("");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    classes[0] ? [classes[0].id] : []
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [displayMode, setDisplayMode] = useState<"ALL_IN_ONE" | "ONE_BY_ONE">(
    "ALL_IN_ONE"
  );
  const [revealMode, setRevealMode] = useState<
    "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE"
  >("EXAM_AFTER_SUBMIT");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleChoices, setShuffleChoices] = useState(false);
  const [openAt, setOpenAt] = useState("");
  const [closeAt, setCloseAt] = useState("");

  const [publishedExam, setPublishedExam] = useState<{
    id: string;
    title: string;
    shareCode: string;
    status: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleFileUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (uploading) return;
    const input = fileInputRef.current;
    const file = selectedFile || input?.files?.[0];
    if (!file) {
      setErrorBanner(
        "Vui lòng chọn một file đề thi (.docx, .pdf, .pptx, .xlsx hoặc .csv)."
      );
      return;
    }

    setErrorBanner("");
    setWarnings([]);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/teacher/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || "Không thể đọc file đề thi.");
        return;
      }

      setFileMeta({
        fileName: data.fileName,
        fileType: data.fileType,
        fileSize: data.fileSize,
        sourceFileKey: data.sourceFileKey,
      });
      setTitle(data.defaultTitle || "Bài kiểm tra mới");
      setQuestions(data.questions || []);
      setWarnings(data.warnings || []);
      setStep(3);
      showToast(`Đã đọc xong ${(data.questions || []).length} câu hỏi từ file.`, "ok");
    } catch {
      setErrorBanner("Lỗi kết nối máy chủ khi tải file lên.");
    } finally {
      setUploading(false);
    }
  }

  const errorQuestions = questions.filter((q) => q.errors.length > 0);
  const validQuestionsCount = questions.length - errorQuestions.length;

  function goToSettings() {
    setErrorBanner("");
    if (questions.length === 0) {
      setErrorBanner("Bài kiểm tra cần ít nhất 1 câu hỏi.");
      return;
    }
    if (errorQuestions.length > 0) {
      setErrorBanner(
        `Vẫn còn ${errorQuestions.length} câu bị lỗi. Vui lòng sửa hết các câu báo đỏ trước khi sang bước cài đặt.`
      );
      return;
    }
    setStep(4);
  }

  async function handleSaveExam(status: "DRAFT" | "PUBLISHED") {
    setErrorBanner("");
    if (
      status === "PUBLISHED" &&
      selectedClassIds.length === 0 &&
      selectedStudentIds.length === 0
    ) {
      setErrorBanner(
        "Vui lòng chọn ít nhất 1 lớp hoặc 1 học sinh được phép làm bài trước khi xuất bản."
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        subject,
        description,
        durationMinutes,
        maxAttempts,
        displayMode,
        revealMode,
        shuffleQuestions,
        shuffleChoices,
        openAt: openAt ? new Date(openAt).toISOString() : null,
        closeAt: closeAt ? new Date(closeAt).toISOString() : null,
        status,
        allowedClassIds: selectedClassIds,
        allowedStudentIds: selectedStudentIds,
        sourceFileName: fileMeta?.fileName || null,
        sourceFileType: fileMeta?.fileType || null,
        sourceFileKey: fileMeta?.sourceFileKey || null,
        sourceFileSize: fileMeta?.fileSize || null,
        questions: questions.map((q) => ({
          content: q.content.trim(),
          explanation: q.explanation.trim(),
          correctOption: q.correctOption!,
          choices: q.choices
            .filter((c) => c.content.trim().length > 0)
            .map((c) => ({ label: c.label, content: c.content.trim() })),
        })),
      };

      const res = await fetch("/api/teacher/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || "Không thể lưu bài kiểm tra.");
        return;
      }

      setPublishedExam(data.exam);
      setStep(5);
    } catch {
      setErrorBanner("Lỗi kết nối máy chủ khi lưu bài kiểm tra.");
    } finally {
      setSaving(false);
    }
  }

  const shareUrl =
    typeof window !== "undefined" && publishedExam
      ? `${window.location.origin}/student/exams/${publishedExam.id}`
      : publishedExam
      ? `/student/exams/${publishedExam.id}`
      : "";

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs font-semibold">
          {[
            { num: 1, label: "1–2. Upload & Đọc file" },
            { num: 3, label: "3. Xem trước & Sửa lỗi" },
            { num: 4, label: "4. Cài đặt bài" },
            { num: 5, label: "5. Xuất bản" },
          ].map((s) => {
            const active = step === s.num;
            const passed = step > s.num;
            return (
              <div
                key={s.num}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-center border transition-all duration-200 ${
                  active
                    ? "border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-100"
                    : passed
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                {passed && (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                )}
                <span>{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{errorBanner}</span>
        </div>
      )}

      <AnimatePresence mode="wait">
      {step === 1 && (
        <motion.section
          key="upload-step-1"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex items-center gap-2.5 text-slate-900">
            <FileUp className="h-5 w-5 text-blue-700" />
            <h2 className="text-lg font-bold">
              Bước 1: Chọn tài liệu câu hỏi có sẵn để tải lên
            </h2>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Hỗ trợ đầy đủ 4 định dạng chuẩn: <strong>Word (.docx)</strong>,{" "}
            <strong>PDF (.pdf có chữ thật)</strong>,{" "}
            <strong>PowerPoint (.pptx)</strong>,{" "}
            <strong>Excel (.xlsx / .csv)</strong>. Giới hạn:{" "}
            <strong>tối đa 4 MB</strong> và <strong>200 câu hỏi/file</strong>.
          </p>

          <form onSubmit={handleFileUpload} className="mt-6 space-y-4">
            <div
              onDragOver={(ev) => {
                ev.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(ev) => {
                ev.preventDefault();
                setDragging(false);
                const f = ev.dataTransfer.files?.[0];
                if (f) {
                  setSelectedFile(f);
                  if (fileInputRef.current && typeof DataTransfer !== "undefined") {
                    const dt = new DataTransfer();
                    dt.items.add(f);
                    fileInputRef.current.files = dt.files;
                  }
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-6 text-center transition-all duration-200 ${
                dragging
                  ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-100"
                  : "border-slate-300 bg-slate-50 hover:border-blue-400"
              }`}
            >
              <input
                ref={fileInputRef}
                name="examFile"
                type="file"
                accept=".docx,.pdf,.pptx,.xlsx,.csv"
                required={!selectedFile}
                onChange={(ev) => setSelectedFile(ev.target.files?.[0] || null)}
                className="mx-auto block w-full max-w-md text-sm text-slate-700 file:mr-4 file:rounded-xl file:border-0 file:bg-blue-700 file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-white hover:file:bg-blue-800"
              />
              {selectedFile && (
                <p className="mt-2 text-xs font-semibold text-blue-700">
                  Đã chọn file: {selectedFile.name}
                </p>
              )}
              <p className="mt-3 text-xs text-slate-500">
                Kéo thả file vào đây hoặc chọn từ máy ·{" "}
                <Link
                  href="/guide"
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Xem hướng dẫn & tải 4 file mẫu (.docx, .pdf, .pptx, .xlsx) tại đây
                </Link>
              </p>
            </div>

            {uploading && (
              <div className="space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
                  <div className="h-full w-2/3 fbu-shimmer rounded-full bg-blue-600" />
                </div>
                <p className="text-xs font-medium text-blue-700">
                  Đang đọc file và phân tích câu hỏi...
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileUp className="h-4 w-4" />
              )}
              <span>
                {uploading ? "Đang đọc file..." : "Tải lên & Đọc câu hỏi"}
              </span>
            </button>
          </form>
        </motion.section>
      )}

      {step === 3 && (
        <motion.section
          key="upload-step-3"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="space-y-4"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 mb-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Đã đọc xong{" "}
                    <CountUpNumber value={questions.length} durationMs={550} />{" "}
                    câu hỏi
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Bước 3: Xem trước câu hỏi đã đọc từ file
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  File: <strong>{fileMeta?.fileName}</strong> · Tổng đọc được:{" "}
                  <strong>
                    <CountUpNumber value={questions.length} durationMs={550} />{" "}
                    câu
                  </strong>{" "}
                  · Hợp lệ:{" "}
                  <strong className="text-emerald-700">
                    {validQuestionsCount}
                  </strong>{" "}
                  · Cần sửa:{" "}
                  <strong className="text-red-700">{errorQuestions.length}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Chọn file khác
                </button>
                <button
                  type="button"
                  onClick={goToSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]"
                >
                  <span>Tiếp tục cài đặt bài</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {warnings.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            {errorQuestions.length > 0 && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                <div className="flex items-center gap-1.5 font-bold text-red-800">
                  <AlertTriangle className="h-4 w-4" />
                  <span>
                    Phát hiện {errorQuestions.length} câu bị lỗi định dạng / thiếu
                    thông tin (bấm vào từng câu bên dưới để sửa):
                  </span>
                </div>
                <ul className="mt-2 space-y-1">
                  {errorQuestions.map((eq) => (
                    <li key={eq.index}>
                      <a
                        href={`#preview-q-${eq.index}`}
                        className="font-semibold underline hover:text-red-700"
                      >
                        Câu {eq.index}
                      </a>
                      : {eq.errors.join(" ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <QuestionListEditor questions={questions} onChange={setQuestions} />
        </motion.section>
      )}

      {step === 4 && (
        <motion.section
          key="upload-step-4"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Bước 4: Cài đặt bài kiểm tra ({questions.length} câu hỏi hợp lệ)
            </h2>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại Xem trước
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên bài kiểm tra *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Môn học / Chủ đề
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mô tả / Ghi chú cho học sinh
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Thời gian làm bài (phút)
              </label>
              <input
                type="number"
                min={1}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 15)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Số lần làm tối đa
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chế độ hiện đáp án & giải thích
              </label>
              <select
                value={revealMode}
                onChange={(e) =>
                  setRevealMode(e.target.value as typeof revealMode)
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              >
                <option value="EXAM_AFTER_SUBMIT">
                  Kiểm tra — Chỉ hiện sau khi nộp bài
                </option>
                <option value="PRACTICE_IMMEDIATE">
                  Ôn tập — Hiện ngay sau khi chọn từng câu
                </option>
                <option value="EXAM_AFTER_CLOSE">
                  Kiểm tra chặt — Chỉ hiện sau giờ đóng bài
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cách hiển thị câu hỏi khi làm bài
              </label>
              <select
                value={displayMode}
                onChange={(e) =>
                  setDisplayMode(e.target.value as typeof displayMode)
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              >
                <option value="ALL_IN_ONE">Toàn bộ bài trên 1 trang</option>
                <option value="ONE_BY_ONE">Hiện từng câu một</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Giờ mở bài (để trống = mở ngay)
              </label>
              <input
                type="datetime-local"
                value={openAt}
                onChange={(e) => setOpenAt(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Giờ đóng bài (để trống = không giới hạn)
              </label>
              <input
                type="datetime-local"
                value={closeAt}
                onChange={(e) => setCloseAt(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="h-4 w-4 accent-blue-700"
              />
              <span>Xáo trộn thứ tự câu hỏi</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={shuffleChoices}
                onChange={(e) => setShuffleChoices(e.target.checked)}
                className="h-4 w-4 accent-blue-700"
              />
              <span>Xáo trộn thứ tự đáp án A/B/C/D</span>
            </label>
          </div>

          <ExamAudiencePicker
            classes={classes}
            allStudents={allStudents}
            selectedClassIds={selectedClassIds}
            selectedStudentIds={selectedStudentIds}
            onClassesChange={setSelectedClassIds}
            onStudentsChange={setSelectedStudentIds}
          />

          <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveExam("DRAFT")}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              Lưu bản nháp
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveExam("PUBLISHED")}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97] disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>
                {saving ? "Đang xuất bản..." : "Bước 5: Xuất bản bài kiểm tra"}
              </span>
            </button>
          </div>
        </motion.section>
      )}

      {step === 5 && publishedExam && (
        <motion.section
          key="upload-step-5"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            {publishedExam.status === "PUBLISHED"
              ? "Xuất bản bài kiểm tra thành công!"
              : "Đã lưu bản nháp bài kiểm tra!"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Bài: <strong>{publishedExam.title}</strong> · Mã bài:{" "}
            <code className="rounded bg-slate-100 px-2 py-0.5 font-mono font-bold">
              {publishedExam.shareCode}
            </code>
          </p>

          {publishedExam.status === "PUBLISHED" && (
            <div className="mx-auto mt-5 max-w-lg rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">
                Link bài kiểm tra gửi học sinh:
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shareUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied ? "Đã chép" : "Sao chép"}
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href={`/teacher/exams/${publishedExam.id}/results`}
              className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Xem trang kết quả & thống kê
            </Link>
            <Link
              href="/teacher/exams"
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Danh sách bài của tôi
            </Link>
          </div>
        </motion.section>
      )}
      </AnimatePresence>
    </div>
  );
}
