"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileUp,
  Plus,
  Send,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Save,
} from "lucide-react";
import {
  CHOICE_LABELS,
  ChoiceLabel,
  ParsedQuestion,
  validateParsedQuestion,
} from "@/lib/parsers/types";

interface ClassOption {
  id: string;
  code: string;
  name: string;
  students: Array<{ id: string; fullName: string; username: string }>;
}

export function TeacherUploadWizard({ classes }: { classes: ClassOption[] }) {
  const [step, setStep] = useState<1 | 3 | 4 | 5>(1);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);

  // File metadata from step 1/2
  const [fileMeta, setFileMeta] = useState<{
    fileName: string;
    fileType: string;
    fileSize: number;
    sourceFileKey: string;
  } | null>(null);

  // Step 3 questions
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);

  // Step 4 settings
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Tiếng Anh");
  const [description, setDescription] = useState("");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    classes[0] ? [classes[0].id] : []
  );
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

  // Step 5 published result
  const [publishedExam, setPublishedExam] = useState<{
    id: string;
    title: string;
    shareCode: string;
    status: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleFileUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = form.elements.namedItem("examFile") as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) {
      setErrorBanner("Vui lòng chọn một file đề thi (.docx, .xlsx hoặc .csv).");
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
    } catch {
      setErrorBanner("Lỗi kết nối máy chủ khi tải file lên.");
    } finally {
      setUploading(false);
    }
  }

  function revalidateQuestion(idx: number, next: ParsedQuestion): ParsedQuestion {
    const validated = validateParsedQuestion({
      index: idx + 1,
      sourceLabel: next.sourceLabel || `Câu ${idx + 1}`,
      content: next.content,
      choices: next.choices,
      correctOption: next.correctOption,
      explanation: next.explanation,
    });
    return validated;
  }

  function updateQuestion(idx: number, updater: (q: ParsedQuestion) => ParsedQuestion) {
    setQuestions((prev) =>
      prev.map((q, i) => (i === idx ? revalidateQuestion(idx, updater(q)) : q))
    );
  }

  function updateChoice(qIdx: number, label: ChoiceLabel, content: string) {
    updateQuestion(qIdx, (q) => {
      const exists = q.choices.some((c) => c.label === label);
      const nextChoices = exists
        ? q.choices.map((c) => (c.label === label ? { ...c, content } : c))
        : [...q.choices, { label, content }].sort(
            (a, b) =>
              CHOICE_LABELS.indexOf(a.label) - CHOICE_LABELS.indexOf(b.label)
          );
      return {
        ...q,
        choices: nextChoices,
      };
    });
  }

  function removeChoice(qIdx: number, label: ChoiceLabel) {
    updateQuestion(qIdx, (q) => ({
      ...q,
      choices: q.choices.filter((c) => c.label !== label),
      correctOption: q.correctOption === label ? null : q.correctOption,
    }));
  }

  function deleteQuestion(idx: number) {
    setQuestions((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((q, newIdx) => revalidateQuestion(newIdx, q))
    );
  }

  function addBlankQuestion() {
    setQuestions((prev) => {
      const nextIdx = prev.length;
      const blank = revalidateQuestion(nextIdx, {
        index: nextIdx + 1,
        sourceLabel: `Câu ${nextIdx + 1} (thêm mới)`,
        content: "",
        choices: [
          { label: "A", content: "" },
          { label: "B", content: "" },
          { label: "C", content: "" },
          { label: "D", content: "" },
        ],
        correctOption: null,
        explanation: "",
        errors: [],
      });
      return [...prev, blank];
    });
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
    if (status === "PUBLISHED" && selectedClassIds.length === 0) {
      setErrorBanner("Vui lòng chọn ít nhất 1 lớp được phép làm bài trước khi xuất bản.");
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
        allowedStudentIds: [],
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
      {/* Thanh tiến trình 5 bước */}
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
                className={`rounded-xl px-3 py-2 text-center border ${
                  active
                    ? "border-blue-600 bg-blue-50 text-blue-800"
                    : passed
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                {s.label}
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

      {/* Bước 1 & 2 */}
      {step === 1 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2.5 text-slate-900">
            <FileUp className="h-5 w-5 text-blue-700" />
            <h2 className="text-lg font-bold">
              Bước 1: Chọn tài liệu câu hỏi có sẵn để tải lên
            </h2>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Hỗ trợ: <strong>Word (.docx)</strong>, <strong>Excel (.xlsx)</strong>{" "}
            và <strong>CSV (.csv)</strong>{" "}
            <span className="text-slate-500">(PDF & PowerPoint sẽ bổ sung ở Phase 2)</span>.
            Giới hạn: <strong>tối đa 4 MB</strong> và{" "}
            <strong>200 câu hỏi/file</strong>.
          </p>

          <form onSubmit={handleFileUpload} className="mt-6 space-y-4">
            <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <input
                name="examFile"
                type="file"
                accept=".docx,.xlsx,.csv"
                required
                className="mx-auto block w-full max-w-md text-sm text-slate-700 file:mr-4 file:rounded-xl file:border-0 file:bg-blue-700 file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-white hover:file:bg-blue-800"
              />
              <p className="mt-3 text-xs text-slate-500">
                Chưa rõ cấu trúc file?{" "}
                <Link
                  href="/guide"
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Xem hướng dẫn & tải file mẫu Word / Excel tại đây
                </Link>
              </p>
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
            >
              <FileUp className="h-4 w-4" />
              <span>
                {uploading ? "Đang đọc và phân tích câu hỏi..." : "Tải lên & Đọc câu hỏi"}
              </span>
            </button>
          </form>
        </section>
      )}

      {/* Bước 3: Xem trước & sửa lỗi */}
      {step === 3 && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Bước 3: Xem trước câu hỏi đã đọc từ file
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  File: <strong>{fileMeta?.fileName}</strong> · Tổng đọc được:{" "}
                  <strong>{questions.length} câu</strong> · Hợp lệ:{" "}
                  <strong className="text-emerald-700">{validQuestionsCount}</strong>{" "}
                  · Cần sửa:{" "}
                  <strong className="text-red-700">{errorQuestions.length}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Chọn file khác
                </button>
                <button
                  type="button"
                  onClick={addBlankQuestion}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm câu thủ công
                </button>
                <button
                  type="button"
                  onClick={goToSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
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

          <div className="space-y-4">
            {questions.map((q, qIdx) => {
              const hasErr = q.errors.length > 0;
              return (
                <div
                  key={qIdx}
                  id={`preview-q-${qIdx + 1}`}
                  className={`rounded-2xl border bg-white p-5 shadow-sm ${
                    hasErr ? "border-red-300 ring-2 ring-red-100" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                        Câu {qIdx + 1}
                      </span>
                      {q.sourceLabel && (
                        <span className="text-xs text-slate-500">
                          ({q.sourceLabel})
                        </span>
                      )}
                      {hasErr ? (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                          Lỗi cần sửa
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          Hợp lệ
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => deleteQuestion(qIdx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa câu
                    </button>
                  </div>

                  {hasErr && (
                    <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      {q.errors.map((err, i) => (
                        <div key={i}>• {err}</div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nội dung câu hỏi *
                      </label>
                      <textarea
                        rows={2}
                        value={q.content}
                        onChange={(e) =>
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            content: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
                      />
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {CHOICE_LABELS.map((label) => {
                        const choiceObj = q.choices.find((c) => c.label === label);
                        const isSelectedCorrect = q.correctOption === label;
                        return (
                          <div
                            key={label}
                            className={`flex items-center gap-2 rounded-xl border p-2.5 ${
                              isSelectedCorrect
                                ? "border-emerald-400 bg-emerald-50/70"
                                : "border-slate-200 bg-slate-50/60"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`correct-${qIdx}`}
                              checked={isSelectedCorrect}
                              onChange={() =>
                                updateQuestion(qIdx, (cur) => ({
                                  ...cur,
                                  correctOption: label,
                                }))
                              }
                              title={`Chọn ${label} làm đáp án đúng`}
                              className="h-4 w-4 accent-emerald-600"
                            />
                            <span className="text-xs font-bold text-slate-700 w-4">
                              {label}.
                            </span>
                            <input
                              type="text"
                              value={choiceObj?.content ?? ""}
                              placeholder={`Lựa chọn ${label}${
                                label === "C" || label === "D" ? " (tùy chọn)" : ""
                              }`}
                              onChange={(e) =>
                                updateChoice(qIdx, label, e.target.value)
                              }
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-600"
                            />
                            {choiceObj && (label === "C" || label === "D") && (
                              <button
                                type="button"
                                onClick={() => removeChoice(qIdx, label)}
                                className="text-xs text-slate-400 hover:text-red-600"
                                title={`Bỏ lựa chọn ${label}`}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Giải thích đáp án (khuyên có)
                      </label>
                      <textarea
                        rows={2}
                        value={q.explanation}
                        onChange={(e) =>
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            explanation: e.target.value,
                          }))
                        }
                        placeholder="Giải thích ngắn gọn vì sao đáp án đúng..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bước 4: Cài đặt bài */}
      {step === 4 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 space-y-5">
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Chọn lớp được phép làm bài *
            </label>
            {classes.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Chưa có lớp học nào trong hệ thống. Vui lòng nhờ Admin tạo lớp trước.
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-3">
                {classes.map((cls) => {
                  const checked = selectedClassIds.includes(cls.id);
                  return (
                    <label
                      key={cls.id}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-xs cursor-pointer ${
                        checked
                          ? "border-blue-600 bg-blue-50 text-blue-900"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedClassIds((prev) =>
                            e.target.checked
                              ? [...prev, cls.id]
                              : prev.filter((id) => id !== cls.id)
                          );
                        }}
                        className="h-4 w-4 accent-blue-700"
                      />
                      <div>
                        <div className="font-bold">{cls.code}</div>
                        <div className="text-[11px] text-slate-500">
                          {cls.name} ({cls.students.length} HS)
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveExam("DRAFT")}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              Lưu bản nháp
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveExam("PUBLISHED")}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {saving ? "Đang xuất bản..." : "Bước 5: Xuất bản bài kiểm tra"}
            </button>
          </div>
        </section>
      )}

      {/* Bước 5: Thành công */}
      {step === 5 && publishedExam && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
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
                Link bài kiểm tra gửi học sinh (chỉ học sinh thuộc lớp được chọn mới vào được):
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
        </section>
      )}
    </div>
  );
}
