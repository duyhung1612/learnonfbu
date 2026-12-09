"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Save, Send } from "lucide-react";
import { ParsedQuestion } from "@/lib/parsers/types";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import { ExamSectionConfig, sumSectionPoints } from "@/lib/exam-sections";
import { useToast } from "./ToastProvider";
import { QuestionListEditor } from "./QuestionListEditor";
import {
  SectionPointsEditor,
  syncSectionsWithQuestions,
} from "./SectionPointsEditor";
import {
  AudienceClassOption,
  AudienceStudentOption,
  ExamAudiencePicker,
} from "./ExamAudiencePicker";
import { ExamCoverPicker } from "./ExamCoverPicker";

interface EditExamProps {
  exam: {
    id: string;
    title: string;
    subject: string;
    language: string;
    description: string;
    coverImageUrl: string | null;
    durationMinutes: number;
    maxAttempts: number;
    displayMode: "ALL_IN_ONE" | "ONE_BY_ONE";
    revealMode: "PRACTICE_IMMEDIATE" | "EXAM_AFTER_SUBMIT" | "EXAM_AFTER_CLOSE";
    shuffleQuestions: boolean;
    shuffleChoices: boolean;
    antiCheatMode: "WARN_ONLY" | "AUTO_SUBMIT_3" | "OFF";
    blockCopyPaste: boolean;
    openAt: string;
    closeAt: string;
    status: "DRAFT" | "PUBLISHED" | "CLOSED";
    isMiniTest: boolean;
    updatedAt: string;
    allowedClassIds: string[];
    allowedStudentIds: string[];
    attemptCount: number;
  };
  initialQuestions: ParsedQuestion[];
  initialSections: ExamSectionConfig[];
  classes: AudienceClassOption[];
  allStudents: AudienceStudentOption[];
  canEdit: boolean;
}

function isoToLocalInput(iso: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
    dt.getHours()
  )}:${pad(dt.getMinutes())}`;
}

export function TeacherExamEditClient({
  exam,
  initialQuestions,
  initialSections,
  classes,
  allStudents,
  canEdit,
}: EditExamProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [title, setTitle] = useState(exam.title);
  const [subject, setSubject] = useState(exam.subject);
  const [language, setLanguage] = useState(exam.language || "Tiếng Anh");
  const [description, setDescription] = useState(exam.description);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(
    exam.coverImageUrl
  );
  const [durationMinutes, setDurationMinutes] = useState(exam.durationMinutes);
  const [maxAttempts, setMaxAttempts] = useState(exam.maxAttempts);
  const [displayMode, setDisplayMode] = useState(exam.displayMode);
  const [revealMode, setRevealMode] = useState(exam.revealMode);
  const [shuffleQuestions, setShuffleQuestions] = useState(exam.shuffleQuestions);
  const [shuffleChoices, setShuffleChoices] = useState(exam.shuffleChoices);
  const [antiCheatMode, setAntiCheatMode] = useState(exam.antiCheatMode || "WARN_ONLY");
  const [blockCopyPaste, setBlockCopyPaste] = useState(exam.blockCopyPaste ?? true);
  const [openAt, setOpenAt] = useState(() => isoToLocalInput(exam.openAt));
  const [closeAt, setCloseAt] = useState(() => isoToLocalInput(exam.closeAt));
  const [status, setStatus] = useState(exam.status);
  const [isMiniTest, setIsMiniTest] = useState(Boolean(exam.isMiniTest));
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(exam.updatedAt);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [allowedClassIds, setAllowedClassIds] = useState<string[]>(
    exam.allowedClassIds
  );
  const [allowedStudentIds, setAllowedStudentIds] = useState<string[]>(
    exam.allowedStudentIds
  );
  const [questions, setQuestions] = useState<ParsedQuestion[]>(initialQuestions);
  const [sections, setSections] = useState<ExamSectionConfig[]>(initialSections);
  const [questionsDirty, setQuestionsDirty] = useState(false);
  const [sectionsDirty, setSectionsDirty] = useState(false);
  const [quickSavingCover, setQuickSavingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const canEditQuestions = canEdit && exam.attemptCount === 0;
  const settingsLockedByAttempts = !canEdit || exam.attemptCount > 0;
  const errorQuestions = questions.filter((q) => q.errors.length > 0);
  const missingAudioQuestions = questions.filter(
    (q) => q.questionType === "LISTENING" && !q.audioFileKey
  );

  async function handleQuickSaveCover(nextUrl: string | null): Promise<boolean> {
    if (!canEdit || quickSavingCover) return false;
    setMsg(null);
    setConflictDetected(false);
    setQuickSavingCover(true);
    try {
      const res = await fetch(`/api/teacher/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coverImageUrl: nextUrl,
          expectedUpdatedAt,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 409) setConflictDetected(true);
        const errText = data?.error || "Không thể lưu ảnh bìa bài kiểm tra.";
        setMsg({ type: "err", text: errText });
        showToast(errText, "err", "Lưu ảnh bìa thất bại");
        return false;
      }
      if (data?.exam?.updatedAt) {
        setExpectedUpdatedAt(data.exam.updatedAt);
      }
      setMsg({ type: "ok", text: "Đã lưu ảnh bìa bài kiểm tra!" });
      showToast("Đã lưu ảnh bìa bài kiểm tra.", "ok", "Lưu ảnh bìa thành công");
      router.refresh();
      return true;
    } catch {
      const errText = "Lỗi kết nối máy chủ khi lưu ảnh bìa.";
      setMsg({ type: "err", text: errText });
      showToast(errText, "err", "Lỗi kết nối");
      return false;
    } finally {
      setQuickSavingCover(false);
    }
  }

  async function submitWithStatus(targetStatus: "DRAFT" | "PUBLISHED" | "CLOSED") {
    if (!canEdit || saving) return;
    setMsg(null);
    setConflictDetected(false);

    const shouldSendQuestionsAndSections =
      canEditQuestions && (questionsDirty || sectionsDirty);

    if (shouldSendQuestionsAndSections && errorQuestions.length > 0) {
      const text = `Còn ${errorQuestions.length} câu bị lỗi. Vui lòng sửa trước khi lưu.`;
      setMsg({ type: "err", text });
      showToast(text, "warn", "Chưa thể lưu thay đổi");
      return;
    }

    if (shouldSendQuestionsAndSections && missingAudioQuestions.length > 0) {
      const labels = missingAudioQuestions
        .map((q) => `Câu ${q.index}`)
        .join(", ");
      const text = `Còn ${missingAudioQuestions.length} câu Nghe chưa có file âm thanh (${labels}). Vui lòng tải file nghe lên trước khi lưu.`;
      setMsg({ type: "err", text });
      showToast(text, "warn", "Thiếu file âm thanh");
      return;
    }

    if (shouldSendQuestionsAndSections) {
      const totalPts = sumSectionPoints(sections);
      if (Math.abs(totalPts - 10) > 0.001) {
        const text =
          totalPts > 10.001
            ? `Vượt quá 10 điểm (hiện tại: ${totalPts}đ). Vui lòng giảm bớt điểm các phần về đúng 10 điểm.`
            : `Chưa đủ 10 điểm (hiện tại: ${totalPts}đ). Tổng điểm các phần phải bằng đúng 10 điểm.`;
        setMsg({ type: "err", text });
        showToast(text, "warn", "Sai tổng điểm phần");
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title,
        subject,
        language,
        description,
        coverImageUrl,
        durationMinutes,
        maxAttempts,
        isMiniTest,
        displayMode,
        revealMode,
        shuffleQuestions,
        shuffleChoices,
        antiCheatMode,
        blockCopyPaste,
        openAt: openAt ? new Date(openAt).toISOString() : null,
        closeAt: closeAt ? new Date(closeAt).toISOString() : null,
        status: targetStatus,
        allowedClassIds,
        allowedStudentIds,
        expectedUpdatedAt,
      };

      if (shouldSendQuestionsAndSections) {
        payload.sections = sections.map((s) => ({
          type: s.type,
          title: s.title,
          instructions: s.instructions || null,
          points: s.points,
        }));
        payload.questions = questions.map((q) => ({
          questionType: q.questionType,
          readingPassage:
            q.questionType === "READING" ? q.readingPassage?.trim() || null : null,
          content: q.content.trim(),
          explanation: q.explanation.trim(),
          correctOption: q.correctOption ?? null,
          choices: (
            q.questionType === "LISTENING" && Boolean(q.imageFileKey)
              ? q.choices
              : q.choices.filter((c) => c.content.trim().length > 0)
          ).map((c) => ({ label: c.label, content: c.content.trim() })),
          essaySubtype: q.essaySubtype ?? null,
          essayPromptHint: q.essayPromptHint || null,
          essaySampleAnswer: q.essaySampleAnswer || null,
          essayAcceptableAnswers: q.essayAcceptableAnswers || [],
          matchingPairs: q.matchingPairs || [],
          audioFileName: q.audioFileName || null,
          audioFileKey: q.audioFileKey || null,
          audioFileSize: q.audioFileSize ?? null,
          audioMimeType: q.audioMimeType || null,
          imageFileName: q.imageFileName || null,
          imageFileKey: q.imageFileKey || null,
          imageFileSize: q.imageFileSize ?? null,
          imageMimeType: q.imageMimeType || null,
        }));
      }

      const res = await fetch(`/api/teacher/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 409) {
          setConflictDetected(true);
        }
        const text = data?.error || "Không thể cập nhật bài kiểm tra.";
        setMsg({ type: "err", text });
        showToast(text, "err", "Không thể lưu thay đổi");
        return;
      }
      if (data?.exam?.updatedAt) {
        setExpectedUpdatedAt(data.exam.updatedAt);
      }
      setQuestionsDirty(false);
      setSectionsDirty(false);
      setStatus(targetStatus);
      const okLabel =
        targetStatus === "PUBLISHED" && exam.status === "DRAFT"
          ? "Đã xuất bản bài nháp thành bài làm!"
          : "Đã lưu thay đổi bài kiểm tra!";
      setMsg({ type: "ok", text: okLabel });
      showToast(okLabel, "ok", "Lưu thành công");
      router.refresh();
    } catch {
      const text = "Lỗi kết nối máy chủ.";
      setMsg({ type: "err", text });
      showToast(text, "err", "Lỗi kết nối");
    } finally {
      setSaving(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    void submitWithStatus(status);
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        {exam.attemptCount > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-950">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <span>
              Bài kiểm tra này đã có <strong>{exam.attemptCount} lượt làm bài</strong>. Hệ thống tự động khóa các cài đặt ảnh hưởng tính công bằng (thời gian làm, số lượt tối đa, giờ mở/đóng, chế độ hiện đáp án và cài đặt trộn câu/đáp án). Bạn vẫn có thể sửa tên bài, trạng thái đóng/mở hoặc danh sách lớp.
            </span>
          </div>
        )}
        {msg && (
          <div
            className={`flex items-center gap-2 rounded-xl border p-3.5 text-sm ${
              msg.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            {msg.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600" />
            )}
            <span>{msg.text}</span>
            {conflictDetected && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="ml-auto rounded-lg bg-red-700 px-3 py-1 text-xs font-semibold text-white hover:bg-red-800"
              >
                Tải lại trang
              </button>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tên bài kiểm tra
            </label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ngôn ngữ đề thi
            </label>
            <select
              disabled={!canEdit}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Môn / Chủ đề
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Chống chuyển tab khi làm bài
            </label>
            <select
              disabled={!canEdit}
              value={antiCheatMode}
              onChange={(e) =>
                setAntiCheatMode(e.target.value as typeof antiCheatMode)
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            >
              <option value="WARN_ONLY">Chỉ cảnh báo & ghi nhận số lần</option>
              <option value="AUTO_SUBMIT_3">
                Tự động nộp sau 3 lần chuyển tab
              </option>
              <option value="OFF">Tắt phát hiện chuyển tab</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mô tả
            </label>
            <textarea
              rows={2}
              disabled={!canEdit}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>
          <ExamCoverPicker
            value={coverImageUrl}
            onChange={setCoverImageUrl}
            onQuickSave={canEdit ? handleQuickSaveCover : undefined}
            quickSaving={quickSavingCover}
            title={title}
            subject={subject}
            revealMode={revealMode}
            isMiniTest={isMiniTest}
            disabled={!canEdit}
          />
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Thời gian làm (phút)
            </label>
            <input
              type="number"
              min={1}
              max={300}
              disabled={settingsLockedByAttempts}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 15)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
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
              disabled={settingsLockedByAttempts}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(Number(e.target.value) || 1)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Chế độ hiện đáp án
            </label>
            <select
              disabled={settingsLockedByAttempts}
              value={revealMode}
              onChange={(e) => setRevealMode(e.target.value as typeof revealMode)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="EXAM_AFTER_SUBMIT">Kiểm tra — Sau khi nộp bài</option>
              <option value="PRACTICE_IMMEDIATE">Ôn tập — Hiện ngay từng câu</option>
              <option value="EXAM_AFTER_CLOSE">
                Kiểm tra chặt — Sau giờ đóng bài
              </option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Trạng thái bài
            </label>
            <select
              disabled={!canEdit}
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            >
              <option value="DRAFT">Nháp (học sinh chưa thấy)</option>
              <option value="PUBLISHED">Đã xuất bản (đang mở)</option>
              <option value="CLOSED">Đã đóng</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Giờ mở bài (để trống = mở ngay)
            </label>
            <input
              type="datetime-local"
              disabled={settingsLockedByAttempts}
              value={openAt}
              onChange={(e) => setOpenAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Giờ đóng bài (để trống = không giới hạn)
            </label>
            <input
              type="datetime-local"
              disabled={settingsLockedByAttempts}
              value={closeAt}
              onChange={(e) => setCloseAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              disabled={settingsLockedByAttempts}
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
              className="h-4 w-4 accent-blue-700"
            />
            <span>Xáo trộn câu hỏi</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              disabled={settingsLockedByAttempts}
              checked={shuffleChoices}
              onChange={(e) => setShuffleChoices(e.target.checked)}
              className="h-4 w-4 accent-blue-700"
            />
            <span>Xáo trộn đáp án</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={blockCopyPaste}
              onChange={(e) => setBlockCopyPaste(e.target.checked)}
              className="h-4 w-4 accent-blue-700"
            />
            <span>Tắt Copy/Paste & chuột phải lúc thi</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={isMiniTest}
              onChange={(e) => setIsMiniTest(e.target.checked)}
              className="h-4 w-4 accent-amber-600"
            />
            <span>Đánh dấu Mini Test (tích chuỗi nhanh)</span>
          </label>
          <select
            disabled={settingsLockedByAttempts}
            value={displayMode}
            onChange={(e) => setDisplayMode(e.target.value as typeof displayMode)}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none disabled:bg-slate-100 disabled:text-slate-500"
          >
            <option value="ALL_IN_ONE">Hiển thị cả trang</option>
            <option value="ONE_BY_ONE">Hiển thị từng câu</option>
          </select>
        </div>

        <ExamAudiencePicker
          classes={classes}
          allStudents={allStudents}
          selectedClassIds={allowedClassIds}
          selectedStudentIds={allowedStudentIds}
          onClassesChange={setAllowedClassIds}
          onStudentsChange={setAllowedStudentIds}
          disabled={!canEdit}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <Link
            href="/teacher/exams"
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            ← Quay lại danh sách
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            {msg && (
              <span
                className={`text-xs font-semibold ${
                  msg.type === "ok" ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {msg.text}
              </span>
            )}
            {canEdit && status === "DRAFT" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitWithStatus("PUBLISHED")}
                data-testid="edit-publish-draft-btn"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {saving ? "Đang xuất bản..." : "Xuất bản thành bài làm"}
              </button>
            )}
            {canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            )}
          </div>
        </div>
      </div>

      <section className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              Cấu trúc phần & phân bổ điểm
            </h2>
            {!canEditQuestions && exam.attemptCount > 0 && (
              <span className="text-xs font-medium text-amber-700">
                Bài đã có {exam.attemptCount} lượt làm nên khóa sửa thang điểm và câu hỏi.
              </span>
            )}
          </div>
          <SectionPointsEditor
            questions={questions}
            sections={sections}
            onChange={(nextSec) => {
              setSectionsDirty(true);
              setSections(nextSec);
            }}
            disabled={!canEditQuestions}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            Danh sách câu hỏi ({questions.length} câu)
          </h2>
        </div>

        <QuestionListEditor
          questions={questions}
          onChange={(nextQ) => {
            setQuestionsDirty(true);
            setSectionsDirty(true);
            setQuestions(nextQ);
            setSections((curSec) => syncSectionsWithQuestions(nextQ, curSec));
          }}
          disabled={!canEditQuestions}
        />
      </section>
    </form>
  );
}
