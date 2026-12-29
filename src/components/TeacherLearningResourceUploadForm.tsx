"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  FolderOpen,
  Globe,
  Loader2,
  Lock,
  Presentation,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import {
  MAX_LEARNING_RESOURCE_SIZE_BYTES,
  getLearningResourceStatusLabel,
  validateLearningResourceFilename,
  type LearningResourceKindValue,
  type LearningResourceStatusValue,
  type RenderedLearningResourceContent,
  type RenderedSlideDeck,
  type RenderedSpreadsheetWorkbook,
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

function colIndexToLetter(index: number): string {
  let num = index + 1;
  let out = "";
  while (num > 0) {
    const rem = (num - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    num = Math.floor((num - 1) / 26);
  }
  return out;
}

function cloneContent<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

interface DraftSessionState {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  sourceFileName: string;
  sourceFileSize: number;
  driveFolderPath: string;
  warnings: string[];
  originalContent: RenderedLearningResourceContent;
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
  const unitLabel = isPptx ? "slide" : "sheet";
  const unitLabelCap = isPptx ? "Slide" : "Sheet";
  const driveCategoryName = isPptx ? "PowerPoint" : "Excel";
  const kindTitle = isPptx
    ? "Bài giảng PowerPoint (.pptx)"
    : "Bài thực hành Excel (.xlsx)";
  const kindDesc = isPptx
    ? "Tải file PowerPoint theo 3 bước rõ ràng: Tải file lên Drive → Kiểm tra từng slide → Đặt tên & Xuất bản cho lớp."
    : "Tải file Excel theo 3 bước rõ ràng: Tải file lên Drive → Kiểm tra từng sheet → Đặt tên & Xuất bản cho lớp.";

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1 state
  const [classId, setClassId] = useState(
    (defaultClassId && classes.some((c) => c.id === defaultClassId)
      ? defaultClassId
      : classes[0]?.id) ?? ""
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [step1Error, setStep1Error] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploadingStep1, setUploadingStep1] = useState(false);

  // Step 2 state (Preview & Edit)
  const [draft, setDraft] = useState<DraftSessionState | null>(null);
  const [editedContent, setEditedContent] =
    useState<RenderedLearningResourceContent | null>(null);
  const [contentModified, setContentModified] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [editingSlideNote, setEditingSlideNote] = useState(false);

  // Step 3 state (Metadata & Publish)
  const [title, setTitle] = useState("");
  const [chapter, setChapter] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("1");
  const [status, setStatus] = useState<LearningResourceStatusValue>("PUBLISHED");
  const [maxViews, setMaxViews] = useState("");
  const [maxViewDurationMinutes, setMaxViewDurationMinutes] = useState("");
  const [step3Error, setStep3Error] = useState("");
  const [publishingStep3, setPublishingStep3] = useState(false);

  // Completed state
  const [completedResource, setCompletedResource] = useState<{
    id: string;
    title: string;
    status: LearningResourceStatusValue;
    renderedItemCount: number;
    classCode: string;
    className: string;
    driveFolderPath: string;
    warnings: string[];
    notifiedStudentCount: number;
  } | null>(null);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === classId) ?? classes[0] ?? null,
    [classId, classes]
  );

  const slideDeck =
    isPptx && editedContent?.kind === "PPTX_LECTURE"
      ? (editedContent as RenderedSlideDeck)
      : null;
  const workbook =
    !isPptx && editedContent?.kind === "XLSX_PRACTICE"
      ? (editedContent as RenderedSpreadsheetWorkbook)
      : null;

  const itemCount = isPptx
    ? slideDeck?.slides.length ?? 0
    : workbook?.sheets.length ?? 0;

  const safePreviewIdx = Math.min(Math.max(0, previewIdx), Math.max(0, itemCount - 1));
  const currentSlide = slideDeck?.slides[safePreviewIdx] ?? null;
  const currentSheet = workbook?.sheets[safePreviewIdx] ?? null;

  function pickFile(file: File | null) {
    setFileError("");
    setStep1Error("");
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

    if (file.size === 0) {
      const msg = "File tải lên bị rỗng (0 byte). Vui lòng chọn file khác.";
      setSelectedFile(null);
      setFileError(msg);
      if (fileInputRef.current) fileInputRef.current.value = "";
      showToast(msg, "err", "File rỗng");
      return;
    }

    if (file.size > MAX_LEARNING_RESOURCE_SIZE_BYTES) {
      const msg = `Dung lượng file (${formatBytes(
        file.size
      )}) vượt quá giới hạn tối đa 15 MB.`;
      setSelectedFile(null);
      setFileError(msg);
      if (fileInputRef.current) fileInputRef.current.value = "";
      showToast(msg, "err", "File quá lớn");
      return;
    }

    setSelectedFile(file);
  }

  async function handleStep1Upload(e: React.FormEvent) {
    e.preventDefault();
    if (uploadingStep1) return;
    setStep1Error("");
    setFileError("");

    if (!classId) {
      setStep1Error("Vui lòng chọn lớp học phần trước khi tải file lên.");
      return;
    }
    if (!selectedFile) {
      const msg = isPptx
        ? "Vui lòng chọn file PowerPoint (.pptx) trước khi tiếp tục."
        : "Vui lòng chọn file Excel (.xlsx) trước khi tiếp tục.";
      setFileError(msg);
      return;
    }

    const nameCheck = validateLearningResourceFilename(selectedFile.name, kind);
    if (!nameCheck.ok) {
      setFileError(nameCheck.error);
      return;
    }

    setUploadingStep1(true);
    try {
      const inferredTitle = selectedFile.name
        .replace(/\.[^.]+$/, "")
        .replace(/_+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("classId", classId);
      fd.append("status", "DRAFT");
      fd.append("title", inferredTitle.length >= 2 ? inferredTitle : "Bài giảng mới");
      fd.append("sortOrder", sortOrder.trim() || "1");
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
            ? "Dung lượng file vượt quá giới hạn truyền tải của máy chủ (HTTP 413). Vui lòng nén ảnh trong file hoặc tách nhỏ file."
            : res.status === 403
            ? "Bạn không có quyền tải bài giảng lên lớp học phần này (HTTP 403)."
            : res.status === 401
            ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại (HTTP 401)."
            : `Lỗi máy chủ khi xử lý file (HTTP ${res.status}). Vui lòng thử lại hoặc báo quản trị viên.`);
        setStep1Error(msg);
        showToast(msg, "err", "Tải file thất bại");
        return;
      }

      const rendered = data.renderedContent as RenderedLearningResourceContent;
      const folderPath =
        data.resource?.driveFolderPath ||
        `Learn on FBU/${driveCategoryName}/${data.resource?.classCode || selectedClass?.code || ""}/`;

      setDraft({
        id: data.resource.id,
        classId: data.resource.classId,
        classCode: data.resource.classCode,
        className: data.resource.className,
        sourceFileName: data.resource.sourceFileName || selectedFile.name,
        sourceFileSize: data.resource.sourceFileSize || selectedFile.size,
        driveFolderPath: folderPath,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
        originalContent: cloneContent(rendered),
      });
      setEditedContent(cloneContent(rendered));
      setContentModified(false);
      setPreviewIdx(0);
      setEditingSlideNote(false);
      setTitle(data.resource.title || inferredTitle);
      setStep(2);

      showToast(
        `Đã tải lên Drive (${data.resource.renderedItemCount} ${unitLabel}). Mời bạn kiểm tra trước khi xuất bản.`,
        "ok",
        "Bước 1 hoàn tất"
      );
    } catch {
      setStep1Error("Lỗi kết nối máy chủ khi tải file lên Google Drive.");
    } finally {
      setUploadingStep1(false);
    }
  }

  // Step 2: Slide / Sheet editing helpers
  function updateSlideTitle(slideIndex: number, newTitle: string) {
    if (!slideDeck) return;
    const next = cloneContent(slideDeck);
    const target = next.slides[slideIndex];
    if (!target) return;
    target.title = newTitle;
    const titleBlock = target.blocks.find(
      (b) => b.type === "text" && b.role === "title"
    );
    if (titleBlock && titleBlock.type === "text") {
      titleBlock.paragraphs = [{ runs: [{ text: newTitle }], align: "l" }];
    }
    setEditedContent(next);
    setContentModified(true);
  }

  function updateSlideNotes(slideIndex: number, newNotes: string) {
    if (!slideDeck) return;
    const next = cloneContent(slideDeck);
    const target = next.slides[slideIndex];
    if (!target) return;
    target.notes = newNotes.trim() ? newNotes : null;
    setEditedContent(next);
    setContentModified(true);
  }

  function deleteSlideBlock(slideIndex: number, blockIndex: number) {
    if (!slideDeck) return;
    const next = cloneContent(slideDeck);
    const target = next.slides[slideIndex];
    if (!target) return;
    target.blocks.splice(blockIndex, 1);
    setEditedContent(next);
    setContentModified(true);
    showToast("Đã xóa khối nội dung lỗi khỏi slide.", "ok");
  }

  function deleteSlide(slideIndex: number) {
    if (!slideDeck || slideDeck.slides.length <= 1) {
      showToast("Cần giữ lại ít nhất 1 slide trong bài giảng.", "err");
      return;
    }
    const next = cloneContent(slideDeck);
    next.slides.splice(slideIndex, 1);
    next.slides = next.slides.map((s, idx) => ({
      ...s,
      index: idx,
      number: idx + 1,
    }));
    next.slideCount = next.slides.length;
    setEditedContent(next);
    setContentModified(true);
    setPreviewIdx((prev) => Math.min(prev, next.slides.length - 1));
    showToast(`Đã xóa slide lỗi (còn ${next.slides.length} slide).`, "ok");
  }

  function renameSheet(sheetIndex: number, newName: string) {
    if (!workbook) return;
    const next = cloneContent(workbook);
    const target = next.sheets[sheetIndex];
    if (!target) return;
    target.name = newName.slice(0, 80);
    setEditedContent(next);
    setContentModified(true);
  }

  function deleteSheet(sheetIndex: number) {
    if (!workbook || workbook.sheets.length <= 1) {
      showToast("Cần giữ lại ít nhất 1 sheet trong bài thực hành.", "err");
      return;
    }
    const next = cloneContent(workbook);
    next.sheets.splice(sheetIndex, 1);
    next.sheets = next.sheets.map((sh, idx) => ({
      ...sh,
      index: idx,
    }));
    next.sheetCount = next.sheets.length;
    setEditedContent(next);
    setContentModified(true);
    setPreviewIdx((prev) => Math.min(prev, next.sheets.length - 1));
    showToast(`Đã xóa sheet lỗi (còn ${next.sheets.length} sheet).`, "ok");
  }

  function restoreOriginalPreview() {
    if (!draft) return;
    setEditedContent(cloneContent(draft.originalContent));
    setContentModified(false);
    setPreviewIdx(0);
    showToast("Đã khôi phục toàn bộ nội dung gốc vừa chuyển đổi.", "ok");
  }

  function backToStep1ForNewFile() {
    setStep(1);
    setSelectedFile(null);
    setFileError("");
    setStep1Error("");
    setStep3Error("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleStep3Publish(e: React.FormEvent) {
    e.preventDefault();
    if (publishingStep3 || !draft) return;
    setStep3Error("");

    if (!classId) {
      setStep3Error("Vui lòng chọn lớp học phần.");
      return;
    }
    if (title.trim().length < 2) {
      setStep3Error(
        `Vui lòng nhập tên bài ${isPptx ? "giảng" : "thực hành"} (tối thiểu 2 ký tự).`
      );
      return;
    }
    if (workbook && workbook.sheets.some((sh) => !sh.name.trim())) {
      setStep3Error("Tên sheet Excel không được để trống. Hãy kiểm tra lại Bước 2.");
      return;
    }

    setPublishingStep3(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        chapter: chapter.trim() || null,
        description: description.trim() || null,
        classId,
        sortOrder: Number(sortOrder) || 0,
        status,
        maxViews: maxViews.trim() ? Number(maxViews.trim()) : null,
        maxViewDurationMinutes: maxViewDurationMinutes.trim()
          ? Number(maxViewDurationMinutes.trim())
          : null,
      };
      if (contentModified && editedContent) {
        payload.renderedContent = editedContent;
      }

      const res = await fetch(`/api/teacher/learning-resources/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data?.error ||
          `Không thể lưu cài đặt xuất bản (HTTP ${res.status}). Vui lòng thử lại.`;
        setStep3Error(msg);
        showToast(msg, "err", "Lưu thất bại");
        return;
      }

      const finalStatus = (data.resource?.status || status) as LearningResourceStatusValue;
      const finalFolder =
        data.resource?.driveFolderPath || draft.driveFolderPath;
      const notifiedCount =
        typeof data.notifiedStudentCount === "number"
          ? data.notifiedStudentCount
          : 0;

      setCompletedResource({
        id: draft.id,
        title: data.resource?.title || title.trim(),
        status: finalStatus,
        renderedItemCount: data.resource?.renderedItemCount ?? itemCount,
        classCode: data.resource?.classCode || selectedClass?.code || draft.classCode,
        className: data.resource?.className || selectedClass?.name || draft.className,
        driveFolderPath: finalFolder,
        warnings: draft.warnings,
        notifiedStudentCount: notifiedCount,
      });

      showToast(
        finalStatus === "PUBLISHED"
          ? `Đã xuất bản bài cho lớp ${
              data.resource?.classCode || draft.classCode
            }${notifiedCount > 0 ? ` và báo chuông tới ${notifiedCount} sinh viên` : ""}.`
          : `Đã lưu bài ở trạng thái "${getLearningResourceStatusLabel(
              finalStatus
            )}".`,
        "ok",
        finalStatus === "PUBLISHED" ? "Xuất bản thành công" : "Đã lưu bài"
      );
    } catch {
      setStep3Error("Lỗi kết nối máy chủ khi lưu thông tin xuất bản.");
    } finally {
      setPublishingStep3(false);
    }
  }

  function resetAllForAnother() {
    setCompletedResource(null);
    setDraft(null);
    setEditedContent(null);
    setContentModified(false);
    setSelectedFile(null);
    setTitle("");
    setChapter("");
    setDescription("");
    setSortOrder("1");
    setStatus("PUBLISHED");
    setMaxViews("");
    setMaxViewDurationMinutes("");
    setFileError("");
    setStep1Error("");
    setStep3Error("");
    setPreviewIdx(0);
    setStep(1);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  if (classes.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Bạn hiện chưa được phân công phụ trách lớp học phần nào. Vui lòng liên hệ
        quản trị viên để gắn lớp trước khi đăng bài giảng hoặc bài thực hành.
      </div>
    );
  }

  if (completedResource) {
    const isPublished = completedResource.status === "PUBLISHED";
    return (
      <section
        data-testid="resource-upload-success"
        className="rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:p-8 space-y-4"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {isPublished
            ? `Đã xuất bản ${isPptx ? "bài giảng PowerPoint" : "bài thực hành Excel"} thành công!`
            : `Đã lưu ${isPptx ? "bài giảng PowerPoint" : "bài thực hành Excel"} (${getLearningResourceStatusLabel(
                completedResource.status
              )})`}
        </h2>
        <div className="mx-auto max-w-xl space-y-1.5 text-sm text-slate-600">
          <p>
            Bài: <strong className="text-slate-900">{completedResource.title}</strong>{" "}
            · Lớp <strong className="text-slate-900">{completedResource.classCode}</strong> ·{" "}
            <strong className="text-slate-900">
              {completedResource.renderedItemCount} {unitLabel}
            </strong>
          </p>
          <p className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200">
            <FolderOpen className="h-3.5 w-3.5 text-blue-600" />
            <span>Google Drive:</span>
            <code className="font-mono font-semibold text-slate-900">
              {completedResource.driveFolderPath}
            </code>
          </p>
          {isPublished && (
            <p className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-700">
              <Bell className="h-3.5 w-3.5" />
              <span>
                {completedResource.notifiedStudentCount > 0
                  ? `Đã gửi thông báo web (chuông) tới ${completedResource.notifiedStudentCount} sinh viên lớp ${completedResource.classCode}.`
                  : `Sinh viên lớp ${completedResource.classCode} đã có thể vào mục Bài giảng để xem ngay.`}
              </span>
            </p>
          )}
          {!isPublished && (
            <p className="text-xs text-amber-800">
              Bài hiện chưa mở công khai cho sinh viên. Bạn có thể xuất bản bất cứ
              lúc nào trong trang Quản lý bài giảng.
            </p>
          )}
        </div>
        {completedResource.warnings.length > 0 && (
          <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs text-amber-900 space-y-1">
            {completedResource.warnings.map((w, idx) => (
              <div key={idx}>• {w}</div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href={`/teacher/resources/${completedResource.id}`}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <BarChart3 className="h-4 w-4" />
            <span>Xem thống kê &amp; quản lý</span>
          </Link>
          <button
            type="button"
            onClick={resetAllForAnother}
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

  const wizardSteps = [
    { num: 1 as const, label: "1. Tải file", desc: `Chọn lớp & file ${acceptAttr}` },
    {
      num: 2 as const,
      label: "2. Kiểm tra nội dung",
      desc: isPptx ? "Xem & sửa từng slide" : "Xem & sửa từng sheet",
    },
    { num: 3 as const, label: "3. Đặt tên & Xuất bản", desc: "Tên bài, lớp, trạng thái" },
  ];

  return (
    <section
      data-testid="resource-upload-wizard"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 space-y-6"
    >
      {/* Header + Thanh tiến trình 3 bước */}
      <div className="space-y-4">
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
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-900">
              Đăng tải {kindTitle} — 3 bước
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">{kindDesc}</p>
          </div>
        </div>

        <ol
          aria-label="Các bước tải lên bài giảng"
          data-testid="resource-wizard-steps"
          className="grid gap-2.5 sm:grid-cols-3"
        >
          {wizardSteps.map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num;
            const canJump =
              (s.num === 1 && step > 1) ||
              (s.num === 2 && Boolean(draft)) ||
              (s.num === 3 && Boolean(draft));
            return (
              <li key={s.num}>
                <button
                  type="button"
                  disabled={!canJump && !isCurrent}
                  onClick={() => {
                    if (s.num === 1) {
                      backToStep1ForNewFile();
                    } else if (draft) {
                      setStep(s.num);
                    }
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                    isCurrent
                      ? isPptx
                        ? "border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200/80"
                        : "border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200/80"
                      : isDone
                      ? "border-emerald-200 bg-emerald-50/50 text-emerald-900 hover:bg-emerald-50"
                      : "border-slate-200 bg-slate-50/70 text-slate-500"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                      isDone
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                        ? isPptx
                          ? "bg-amber-600 text-white"
                          : "bg-emerald-700 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isDone ? <Check className="h-4 w-4" /> : s.num}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{s.label}</div>
                    <div className="truncate text-[11px] opacity-80">{s.desc}</div>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* ========================== BƯỚC 1: TẢI FILE ========================== */}
      {step === 1 && (
        <form onSubmit={handleStep1Upload} className="space-y-5" data-testid="resource-step-1">
          {step1Error && (
            <div
              role="alert"
              data-testid="resource-step1-error"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{step1Error}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Chọn lớp học phần *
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

            <div className="flex flex-col justify-end">
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950">
                <div className="flex items-center gap-1.5 font-bold text-blue-800">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Thư mục lưu file gốc trên Google Drive</span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] font-semibold text-blue-900">
                  Learn on FBU/{driveCategoryName}/{selectedClass?.code || "..."}/
                </div>
              </div>
            </div>
          </div>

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
              <div className="flex flex-col items-center py-3 text-center space-y-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-xs transition active:scale-[0.98] ${
                    isPptx
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-emerald-700 hover:bg-emerald-800"
                  }`}
                >
                  <FileUp className="h-4 w-4" />
                  <span>
                    Chọn file {isPptx ? "PowerPoint (.pptx)" : "Excel (.xlsx)"}
                  </span>
                </button>
                <p className="max-w-lg text-xs leading-relaxed text-slate-600">
                  Kéo thả hoặc bấm để chọn file <strong>{acceptAttr}</strong> (tối đa
                  15 MB). File gốc được cất an toàn trên Google Drive ở chế độ hạn chế;
                  bài được tạo ở trạng thái <strong>Nháp</strong> để bạn xem trước ở
                  Bước 2, <strong>sinh viên chưa thấy</strong> cho tới khi bạn bấm Xuất bản
                  ở Bước 3.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex min-w-0 items-center gap-3">
                  {isPptx ? (
                    <Presentation className="h-9 w-9 shrink-0 text-amber-600" />
                  ) : (
                    <FileSpreadsheet className="h-9 w-9 shrink-0 text-emerald-700" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div
                      data-testid="resource-selected-filename"
                      className="truncate text-sm font-bold text-slate-900"
                    >
                      {selectedFile.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span className="font-mono font-semibold text-slate-800">
                        {formatBytes(selectedFile.size)}
                      </span>
                      <span>·</span>
                      <span>
                        Lớp:{" "}
                        <strong className="text-blue-700">
                          {selectedClass?.code} — {selectedClass?.name}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingStep1}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Đổi file</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingStep1}
                    onClick={() => pickFile(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Xóa</span>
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <Link
              href="/teacher/resources"
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline"
            >
              Xem danh sách bài giảng &amp; thực hành đã đăng →
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              {draft && (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <span>Quay lại bản nháp đang kiểm tra</span>
                </button>
              )}
              <button
                type="submit"
                disabled={uploadingStep1 || !selectedFile}
                data-testid="resource-step1-next"
                className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50 ${
                  isPptx
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {uploadingStep1 ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                <span>
                  {uploadingStep1
                    ? "Đang tải lên Drive & chuyển đổi..."
                    : "Tải lên & Kiểm tra ở Bước 2"}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ===================== BƯỚC 2: KIỂM TRA NỘI DUNG ===================== */}
      {step === 2 && draft && editedContent && (
        <div className="space-y-5" data-testid="resource-step-2">
          {/* Thanh trạng thái bản nháp */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/90 px-2.5 py-0.5 font-extrabold text-amber-950">
                <EyeOff className="h-3.5 w-3.5" />
                <span>Bản nháp — sinh viên chưa thấy</span>
              </span>
              <span className="font-semibold text-slate-800">
                {draft.sourceFileName} ({formatBytes(draft.sourceFileSize)})
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-bold text-blue-800">
                {itemCount} {unitLabel}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-[11px] text-slate-700">
                {draft.driveFolderPath}
              </span>
            </div>
            {contentModified && (
              <button
                type="button"
                onClick={restoreOriginalPreview}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-bold text-amber-900 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Khôi phục bản gốc</span>
              </button>
            )}
          </div>

          {draft.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <div className="font-bold">Lưu ý khi chuyển đổi file:</div>
              {draft.warnings.map((w, idx) => (
                <div key={idx}>• {w}</div>
              ))}
            </div>
          )}

          {/* Xem trước & sửa PowerPoint */}
          {isPptx && slideDeck && currentSlide && (
            <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
              {/* Cột danh sách slide */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Danh sách slide ({slideDeck.slides.length})</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {safePreviewIdx + 1}/{slideDeck.slides.length}
                  </span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1 lg:max-h-[470px] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:pr-1">
                  {slideDeck.slides.map((s) => {
                    const active = s.index === safePreviewIdx;
                    return (
                      <button
                        key={s.index}
                        type="button"
                        onClick={() => {
                          setPreviewIdx(s.index);
                          setEditingSlideNote(false);
                        }}
                        className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition lg:w-full ${
                          active
                            ? "border-amber-500 bg-amber-50 font-bold text-amber-950 shadow-2xs"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold ${
                            active
                              ? "bg-amber-600 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {s.number}
                        </span>
                        <span className="max-w-[140px] truncate lg:max-w-none lg:flex-1">
                          {s.title || `Slide ${s.number}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Khung xem trước & chỉnh sửa slide hiện tại */}
              <div className="min-w-0 space-y-3">
                {/* Thanh chỉnh sửa nhanh slide */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900">
                      Slide {currentSlide.number}/{slideDeck.slides.length}
                    </span>
                    <input
                      type="text"
                      aria-label="Sửa tiêu đề slide"
                      data-testid="preview-slide-title-input"
                      value={currentSlide.title}
                      onChange={(e) =>
                        updateSlideTitle(safePreviewIdx, e.target.value)
                      }
                      placeholder="Tiêu đề slide..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingSlideNote((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Ghi chú</span>
                    </button>
                    <button
                      type="button"
                      data-testid="preview-delete-slide"
                      disabled={slideDeck.slides.length <= 1}
                      onClick={() => deleteSlide(safePreviewIdx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa slide lỗi</span>
                    </button>
                  </div>
                </div>

                {editingSlideNote && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-1.5">
                    <label className="block text-xs font-bold text-blue-900">
                      Ghi chú bài giảng cho Slide {currentSlide.number}
                    </label>
                    <textarea
                      rows={2}
                      value={currentSlide.notes || ""}
                      onChange={(e) =>
                        updateSlideNotes(safePreviewIdx, e.target.value)
                      }
                      placeholder="Nhập ghi chú giải thích thêm cho sinh viên (tùy chọn)..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600"
                    />
                  </div>
                )}

                {/* Thẻ xem trước slide */}
                <div
                  data-testid="preview-slide-stage"
                  className="overflow-hidden rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-7 space-y-4 min-h-[300px]"
                >
                  {currentSlide.blocks.length === 0 ? (
                    <p className="py-12 text-center text-sm text-slate-400">
                      (Slide {currentSlide.number} không có nội dung — bạn có thể bấm
                      &quot;Xóa slide lỗi&quot; ở trên nếu slide này bị trống.)
                    </p>
                  ) : (
                    currentSlide.blocks.map((blk, bIdx) => (
                      <div
                        key={bIdx}
                        className="group relative rounded-xl border border-transparent p-1.5 transition hover:border-slate-200 hover:bg-slate-50/60"
                      >
                        <button
                          type="button"
                          title="Xóa khối này nếu bị lỗi hiển thị"
                          onClick={() => deleteSlideBlock(safePreviewIdx, bIdx)}
                          className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-md border border-red-200 bg-white/95 px-2 py-0.5 text-[10px] font-bold text-red-600 opacity-0 shadow-2xs transition group-hover:opacity-100 focus:opacity-100 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Xóa khối</span>
                        </button>

                        {blk.type === "text" && blk.role === "title" && (
                          <div className="border-b border-blue-700/20 pb-2 pr-16">
                            {blk.paragraphs.map((p, pIdx) => (
                              <h3
                                key={pIdx}
                                className="break-words text-lg font-extrabold text-blue-950 sm:text-xl"
                              >
                                {p.runs.map((r, rIdx) => (
                                  <span key={rIdx}>{r.text}</span>
                                ))}
                              </h3>
                            ))}
                          </div>
                        )}

                        {blk.type === "text" && blk.role === "subtitle" && (
                          <div className="space-y-1 pr-16 text-sm text-slate-600">
                            {blk.paragraphs.map((p, pIdx) => (
                              <p key={pIdx} className="break-words font-medium">
                                {p.runs.map((r, rIdx) => (
                                  <span key={rIdx}>{r.text}</span>
                                ))}
                              </p>
                            ))}
                          </div>
                        )}

                        {blk.type === "text" && blk.role === "body" && (
                          <div className="space-y-1.5 pr-16 text-sm text-slate-800">
                            {blk.paragraphs.map((p, pIdx) => {
                              const hasBullet = typeof p.bulletLevel === "number";
                              return (
                                <p
                                  key={pIdx}
                                  className={`break-words [overflow-wrap:anywhere] ${
                                    hasBullet ? "pl-4" : ""
                                  }`}
                                >
                                  {hasBullet && (
                                    <span className="mr-1.5 font-bold text-blue-700">
                                      •
                                    </span>
                                  )}
                                  {p.runs.map((r, rIdx) => (
                                    <span
                                      key={rIdx}
                                      className={`${r.bold ? "font-bold" : ""} ${
                                        r.italic ? "italic" : ""
                                      }`}
                                    >
                                      {r.text}
                                    </span>
                                  ))}
                                </p>
                              );
                            })}
                          </div>
                        )}

                        {blk.type === "table" && (
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full border-collapse text-left text-xs">
                              <tbody>
                                {blk.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className={
                                      rIdx === 0
                                        ? "bg-blue-50 font-bold text-blue-950"
                                        : rIdx % 2 === 1
                                        ? "bg-white text-slate-700"
                                        : "bg-slate-50/70 text-slate-700"
                                    }
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="border border-slate-200 px-2.5 py-1.5 break-words"
                                      >
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {blk.type === "image" && (() => {
                          const imgSrc = blk.assetId
                            ? `/api/learning-resources/${encodeURIComponent(
                                draft.id
                              )}/media/${encodeURIComponent(blk.assetId)}`
                            : blk.dataUrl || "";
                          if (!imgSrc) return null;
                          return (
                            <div className="flex justify-center rounded-xl bg-slate-50 p-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={imgSrc}
                                alt={blk.alt}
                                className="max-h-[300px] max-w-full rounded-lg object-contain"
                              />
                            </div>
                          );
                        })()}

                        {blk.type === "notice" && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            {blk.message}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Nút chuyển slide trong Bước 2 */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={safePreviewIdx <= 0}
                    onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Slide trước</span>
                  </button>
                  <span className="font-mono text-xs font-bold text-slate-600">
                    Slide {currentSlide.number} / {slideDeck.slides.length}
                  </span>
                  <button
                    type="button"
                    disabled={safePreviewIdx >= slideDeck.slides.length - 1}
                    onClick={() =>
                      setPreviewIdx((i) =>
                        Math.min(slideDeck.slides.length - 1, i + 1)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <span>Slide sau</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Xem trước & sửa Excel */}
          {!isPptx && workbook && currentSheet && (
            <div className="space-y-3" data-testid="preview-xlsx-stage">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <span className="px-1 text-xs font-bold text-slate-600">
                  Sheet ({workbook.sheets.length}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {workbook.sheets.map((sh) => (
                    <button
                      key={sh.index}
                      type="button"
                      onClick={() => setPreviewIdx(sh.index)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                        sh.index === safePreviewIdx
                          ? "border-emerald-600 bg-emerald-700 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-emerald-50"
                      }`}
                    >
                      {sh.name} ({sh.rowCount}×{sh.colCount})
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 text-xs font-bold text-slate-600">
                    Tên sheet:
                  </span>
                  <input
                    type="text"
                    aria-label="Đổi tên sheet"
                    data-testid="preview-sheet-name-input"
                    value={currentSheet.name}
                    onChange={(e) => renameSheet(safePreviewIdx, e.target.value)}
                    className="min-w-0 max-w-xs flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <button
                  type="button"
                  data-testid="preview-delete-sheet"
                  disabled={workbook.sheets.length <= 1}
                  onClick={() => deleteSheet(safePreviewIdx)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa sheet lỗi</span>
                </button>
              </div>

              <div className="max-h-[420px] overflow-auto rounded-2xl border border-slate-300 bg-white">
                <table className="w-max min-w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
                    <tr>
                      <th className="border border-slate-300 bg-slate-200 px-2.5 py-1.5 text-center font-mono text-[11px]">
                        #
                      </th>
                      {Array.from({ length: currentSheet.colCount }).map((_, cIdx) => (
                        <th
                          key={cIdx}
                          className="border border-slate-300 px-3 py-1.5 text-center font-mono text-[11px] whitespace-nowrap"
                        >
                          {colIndexToLetter(cIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {currentSheet.rows.slice(0, 60).map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={rIdx % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                      >
                        <td className="border border-slate-200 bg-slate-100 px-2 py-1 text-center font-mono text-[11px] text-slate-500">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`max-w-[260px] break-words border border-slate-200 px-2.5 py-1.5 ${
                              cell?.b ? "font-bold text-slate-900" : "text-slate-700"
                            }`}
                          >
                            {cell?.v ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {currentSheet.rowCount > 60 && (
                <p className="text-[11px] text-slate-500">
                  Đang xem trước 60/{currentSheet.rowCount} dòng đầu của sheet. Khi
                  xuất bản, sinh viên sẽ xem đầy đủ {currentSheet.rowCount} dòng.
                </p>
              )}
            </div>
          )}

          {/* Điều hướng Bước 2 */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={backToStep1ForNewFile}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Quay lại Bước 1 tải file khác</span>
            </button>
            <button
              type="button"
              data-testid="resource-step2-next"
              onClick={() => setStep(3)}
              className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] ${
                isPptx
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-emerald-700 hover:bg-emerald-800"
              }`}
            >
              <span>Nội dung đạt — Sang Bước 3 đặt tên &amp; xuất bản</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== BƯỚC 3: ĐẶT TÊN & XUẤT BẢN ==================== */}
      {step === 3 && draft && (
        <form onSubmit={handleStep3Publish} className="space-y-5" data-testid="resource-step-3">
          {step3Error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{step3Error}</span>
            </div>
          )}

          {/* Tóm tắt file đã kiểm tra */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                File: <strong>{draft.sourceFileName}</strong> ({formatBytes(draft.sourceFileSize)})
              </span>
              <span>·</span>
              <strong>
                {itemCount} {unitLabel}
              </strong>
              {contentModified && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 font-bold text-blue-800">
                  Đã chỉnh sửa ở Bước 2
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="font-bold text-blue-700 hover:underline"
            >
              Xem lại {unitLabelCap}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Tên bài {isPptx ? "giảng" : "thực hành"} *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                data-testid="resource-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isPptx
                    ? "VD: Chương 1 — Tổng quan Khai phá dữ liệu"
                    : "VD: Bài thực hành 1 — Hàm VLOOKUP"
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Lớp học phần *
              </label>
              <AnimatedSelect
                ariaLabel="Lớp học phần xuất bản"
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
              <label className="mb-1 block text-xs font-bold text-slate-700">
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
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Thứ tự hiển thị trong lớp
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
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Giới hạn số lần xem (trống = không giới hạn)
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
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Thời lượng tối đa mỗi lần (phút, trống = KGH)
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
              <label className="mb-1 block text-xs font-bold text-slate-700">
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

          {/* Chọn trạng thái: Xuất bản / Nháp / Đóng */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Trạng thái bài giảng *
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  val: "PUBLISHED" as const,
                  title: "Xuất bản ngay",
                  desc: `Hiện cho sinh viên lớp ${
                    selectedClass?.code || ""
                  } & gửi thông báo chuông.`,
                  icon: <Globe className="h-4 w-4" />,
                  activeCls:
                    "border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200",
                },
                {
                  val: "DRAFT" as const,
                  title: "Lưu bản nháp",
                  desc: "Chỉ giảng viên & Admin thấy. Sinh viên chưa nhìn thấy bài.",
                  icon: <EyeOff className="h-4 w-4" />,
                  activeCls:
                    "border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200",
                },
                {
                  val: "CLOSED" as const,
                  title: "Đóng tạm",
                  desc: "Tạm khóa quyền xem của sinh viên, có thể mở lại sau.",
                  icon: <Lock className="h-4 w-4" />,
                  activeCls:
                    "border-slate-600 bg-slate-100 text-slate-950 ring-2 ring-slate-200",
                },
              ].map((opt) => {
                const active = status === opt.val;
                return (
                  <button
                    key={opt.val}
                    type="button"
                    data-testid={`resource-status-option-${opt.val}`}
                    aria-pressed={active}
                    onClick={() => setStatus(opt.val)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? opt.activeCls
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      {opt.icon}
                      <span>{opt.title}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed opacity-85">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Quay lại Bước 2 kiểm tra</span>
            </button>
            <button
              type="submit"
              disabled={publishingStep3}
              data-testid="resource-step3-submit"
              className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60 ${
                status === "PUBLISHED"
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-blue-700 hover:bg-blue-800"
              }`}
            >
              {publishingStep3 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : status === "PUBLISHED" ? (
                <Eye className="h-4 w-4" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>
                {publishingStep3
                  ? "Đang lưu..."
                  : status === "PUBLISHED"
                  ? "Xuất bản bài giảng ngay"
                  : status === "DRAFT"
                  ? "Lưu bản nháp"
                  : "Lưu & tạm đóng"}
              </span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
