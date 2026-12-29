"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Presentation,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  MAX_LEARNING_RESOURCE_SIZE_BYTES,
  validateLearningResourceFilename,
  type LearningResourceKindValue,
} from "@/lib/learning-resources/types";
import { AnimatedSelect } from "./AnimatedSelect";
import { useToast } from "./ToastProvider";

export interface UploadClassOption {
  id: string;
  code: string;
  name: string;
  studentCount?: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function TeacherLearningResourceUploadForm({
  kind,
  classes,
  defaultClassId,
}: {
  kind: LearningResourceKindValue;
  classes: UploadClassOption[];
  defaultClassId?: string;
}) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isPptx = kind === "PPTX_LECTURE";
  const acceptAttr = isPptx ? ".pptx" : ".xlsx";
  const kindTitle = isPptx ? "Bài giảng PowerPoint (.pptx)" : "Bài thực hành Excel (.xlsx)";
  const kindDesc = isPptx
    ? "File là slide bài giảng, không cần câu hỏi, không cần đáp án. Sau khi đăng, sinh viên chỉ xem slide trên web, không làm bài và không tải xuống."
    : "File là bài thực hành mẫu, không cần câu hỏi, không cần đáp án. Sau khi đăng, sinh viên chỉ xem sheet trên web, không làm bài và không tải xuống.";

  const [classId, setClassId] = useState(
    (defaultClassId && classes.some((c) => c.id === defaultClassId)
      ? defaultClassId
      : classes[0]?.id) ?? ""
  );
  const [title, setTitle] = useState("");
  const [chapter, setChapter] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("1");
  const [isOpen, setIsOpen] = useState(true);
  const [maxViews, setMaxViews] = useState("");
  const [maxViewDurationMinutes, setMaxViewDurationMinutes] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdResource, setCreatedResource] = useState<{
    id: string;
    title: string;
    renderedItemCount: number;
    classCode: string;
    warnings: string[];
  } | null>(null);

  function pickFile(file: File | null) {
    setFileError("");
    setSubmitError("");
    if (!file) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const nameCheck = validateLearningResourceFilename(file.name, kind);
    if (!nameCheck.ok) {
      setSelectedFile(null);
      setFileError(nameCheck.error);
      if (fileInputRef.current) fileInputRef.current.value = "";
      showToast(nameCheck.error, "err", "Sai định dạng file");
      return;
    }

    if (file.size > MAX_LEARNING_RESOURCE_SIZE_BYTES) {
      const msg = `Dung lượng file (${formatBytes(file.size)}) vượt quá giới hạn tối đa 15 MB.`;
      setSelectedFile(null);
      setFileError(msg);
      if (fileInputRef.current) fileInputRef.current.value = "";
      showToast(msg, "err", "File quá lớn");
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      const inferred = file.name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim();
      setTitle(inferred);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError("");

    if (!classId) {
      setSubmitError("Vui lòng chọn lớp học phần phụ trách.");
      return;
    }
    if (title.trim().length < 2) {
      setSubmitError("Vui lòng nhập tên bài giảng / bài thực hành (tối thiểu 2 ký tự).");
      return;
    }
    if (!selectedFile) {
      const msg = isPptx
        ? "Vui lòng chọn file PowerPoint (.pptx) trước khi tải lên."
        : "Vui lòng chọn file Excel (.xlsx) trước khi tải lên.";
      setFileError(msg);
      return;
    }

    const nameCheck = validateLearningResourceFilename(selectedFile.name, kind);
    if (!nameCheck.ok) {
      setFileError(nameCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("classId", classId);
      fd.append("title", title.trim());
      fd.append("chapter", chapter.trim());
      fd.append("description", description.trim());
      fd.append("sortOrder", sortOrder.trim() || "0");
      fd.append("isOpen", isOpen ? "true" : "false");
      if (maxViews.trim()) fd.append("maxViews", maxViews.trim());
      if (maxViewDurationMinutes.trim()) {
        fd.append("maxViewDurationMinutes", maxViewDurationMinutes.trim());
      }
      fd.append("file", selectedFile);

      const res = await fetch("/api/teacher/learning-resources", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data?.error ||
          (res.status === 413
            ? "Dung lượng file vượt quá giới hạn truyền tải một lượt của máy chủ (HTTP 413). Vui lòng giảm dung lượng ảnh trong file hoặc tách thành phần nhỏ hơn."
            : res.status === 403
            ? "Bạn không có quyền đăng tải tài liệu vào lớp học phần này (HTTP 403)."
            : res.status === 401
            ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại (HTTP 401)."
            : `Lỗi máy chủ khi xử lý file (HTTP ${res.status}). Vui lòng thử lại hoặc báo quản trị viên.`);
        setSubmitError(msg);
        showToast(msg, "err", "Tải lên thất bại");
        return;
      }

      setCreatedResource({
        id: data.resource.id,
        title: data.resource.title,
        renderedItemCount: data.resource.renderedItemCount,
        classCode: data.resource.classCode,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      });
      showToast(
        `Đã tải lên & chuyển đổi thành công (${data.resource.renderedItemCount} ${
          isPptx ? "slide" : "sheet"
        }).`,
        "ok",
        "Đăng thành công"
      );
    } catch {
      setSubmitError("Lỗi kết nối máy chủ khi tải file lên.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetFormForAnother() {
    setCreatedResource(null);
    setSelectedFile(null);
    setTitle("");
    setChapter("");
    setDescription("");
    setFileError("");
    setSubmitError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  if (classes.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Bạn hiện chưa được phân công phụ trách lớp học phần nào. Vui lòng liên hệ quản trị viên để gắn lớp trước khi đăng bài giảng hoặc bài thực hành.
      </div>
    );
  }

  if (createdResource) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          Đã đăng {isPptx ? "bài giảng PowerPoint" : "bài thực hành Excel"} thành công!
        </h2>
        <p className="text-sm text-slate-600">
          Bài: <strong>{createdResource.title}</strong> · Lớp{" "}
          <strong>{createdResource.classCode}</strong> · Đã chuyển đổi sẵn{" "}
          <strong>
            {createdResource.renderedItemCount} {isPptx ? "slide" : "sheet"}
          </strong>{" "}
          (sinh viên mở xem trực tiếp, chuyển slide/sheet không gọi lại API).
        </p>
        {createdResource.warnings.length > 0 && (
          <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs text-amber-900 space-y-1">
            {createdResource.warnings.map((w, idx) => (
              <div key={idx}>• {w}</div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href={`/teacher/resources/${createdResource.id}`}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <BarChart3 className="h-4 w-4" />
            <span>Xem thống kê &amp; quản lý</span>
          </Link>
          <button
            type="button"
            onClick={resetFormForAnother}
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Tải lên file khác
          </button>
          <Link
            href="/teacher/resources"
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Danh sách bài giảng &amp; thực hành
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isPptx
              ? "bg-amber-100 text-amber-700"
              : "bg-emerald-100 text-emerald-700"
          }`}
        >
          {isPptx ? (
            <Presentation className="h-5 w-5" />
          ) : (
            <FileSpreadsheet className="h-5 w-5" />
          )}
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Đăng tải {kindTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{kindDesc}</p>
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{submitError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <input
          ref={fileInputRef}
          type="file"
          accept={acceptAttr}
          data-testid={`resource-file-input-${isPptx ? "pptx" : "xlsx"}`}
          onChange={(e) => pickFile(e.target.files?.[0] || null)}
          className="sr-only"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0] || null;
            if (f) pickFile(f);
          }}
          className={`rounded-2xl border-2 p-6 transition ${
            dragging
              ? "border-blue-500 bg-blue-50/70"
              : selectedFile
              ? isPptx
                ? "border-amber-400 bg-amber-50/40"
                : "border-emerald-400 bg-emerald-50/40"
              : "border-dashed border-slate-300 bg-slate-50 hover:border-slate-400"
          }`}
        >
          {!selectedFile ? (
            <div className="flex flex-col items-center text-center py-2 space-y-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] ${
                  isPptx
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                <FileUp className="h-4 w-4" />
                <span>Chọn file {isPptx ? "PowerPoint (.pptx)" : "Excel (.xlsx)"}</span>
              </button>
              <p className="text-xs text-slate-500">
                Chỉ chấp nhận <strong>{acceptAttr}</strong> (tối đa 15 MB).{" "}
                {isPptx
                  ? "File slide bài giảng — không cần câu hỏi/đáp án. VD: Bai-giang-Chuong1.pptx."
                  : "File bài thực hành mẫu — không cần câu hỏi/đáp án. VD: Thuc-hanh-VLOOKUP.xlsx."}{" "}
                Hệ thống chuyển đổi 1 lần để sinh viên xem nhanh, không tải xuống.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex min-w-0 items-center gap-3">
                {isPptx ? (
                  <Presentation className="h-8 w-8 shrink-0 text-amber-600" />
                ) : (
                  <FileSpreadsheet className="h-8 w-8 shrink-0 text-emerald-700" />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900">
                    {selectedFile.name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatBytes(selectedFile.size)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Đổi file
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => pickFile(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa
                </button>
              </div>
            </div>
          )}
        </div>

        {fileError && (
          <div
            role="alert"
            data-testid="resource-file-error"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{fileError}</span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Lớp học phần *
            </label>
            <AnimatedSelect
              ariaLabel="Lớp học phần"
              size="md"
              value={classId}
              onChange={setClassId}
              options={classes.map((c) => ({
                value: c.id,
                label: `${c.code} — ${c.name}`,
              }))}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tên bài {isPptx ? "giảng" : "thực hành"} *
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isPptx
                  ? "VD: Chương 1 — Tổng quan môn học"
                  : "VD: Bài thực hành 1 — Hàm VLOOKUP"
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Chương / Mục
            </label>
            <input
              type="text"
              maxLength={120}
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="VD: Chương 1, Tuần 2..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Thứ tự hiển thị
            </label>
            <input
              type="number"
              min={0}
              max={9999}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Giới hạn số lần xem (để trống = không giới hạn)
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={maxViews}
              onChange={(e) => setMaxViews(e.target.value)}
              placeholder="Không giới hạn"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Thời lượng xem tối đa mỗi lần (phút, trống = không giới hạn)
            </label>
            <input
              type="number"
              min={1}
              max={480}
              value={maxViewDurationMinutes}
              onChange={(e) => setMaxViewDurationMinutes(e.target.value)}
              placeholder="Không giới hạn"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mô tả ngắn (tùy chọn)
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú nội dung hoặc yêu cầu xem bài cho sinh viên..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={isOpen}
            onChange={(e) => setIsOpen(e.target.checked)}
            className="h-4 w-4 accent-blue-700"
          />
          <span>Mở cho sinh viên trong lớp xem ngay sau khi đăng</span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <Link
            href="/teacher/resources"
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline"
          >
            Xem danh sách bài giảng &amp; thực hành đã đăng →
          </Link>
          <button
            type="submit"
            disabled={submitting}
            data-testid="resource-upload-submit"
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60 ${
              isPptx
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-emerald-700 hover:bg-emerald-800"
            }`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileUp className="h-4 w-4" />
            )}
            <span>
              {submitting
                ? "Đang tải lên & chuyển đổi..."
                : isPptx
                ? "Đăng bài giảng PowerPoint"
                : "Đăng bài thực hành Excel"}
            </span>
          </button>
        </div>
      </form>
    </section>
  );
}
