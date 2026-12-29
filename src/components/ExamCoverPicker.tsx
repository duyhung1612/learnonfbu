"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Save,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { EXAM_COVER_PRESETS, resolveExamCoverUrl } from "@/lib/exam-cover";

interface ExamCoverPickerProps {
  value: string | null;
  onChange: (nextUrl: string | null) => void;
  onQuickSave?: (nextUrl: string | null) => Promise<boolean>;
  quickSaving?: boolean;
  title?: string;
  subject?: string;
  revealMode?: string;
  isMiniTest?: boolean;
  disabled?: boolean;
}

const ACCEPTED_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i;

function encodeCanvasUnderLimit(
  img: HTMLImageElement,
  maxBytes = 360_000
): string | null {
  const attempts: Array<{ w: number; h: number; q: number }> = [
    { w: 760, h: 380, q: 0.82 },
    { w: 760, h: 380, q: 0.68 },
    { w: 760, h: 380, q: 0.52 },
    { w: 640, h: 320, q: 0.66 },
    { w: 520, h: 260, q: 0.56 },
  ];

  for (const cfg of attempts) {
    const canvas = document.createElement("canvas");
    canvas.width = cfg.w;
    canvas.height = cfg.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Tô nền trắng trước khi vẽ để ảnh PNG trong suốt không bị đen nền khi xuất JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cfg.w, cfg.h);

    const scale = Math.max(cfg.w / img.width, cfg.h / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (cfg.w - drawW) / 2;
    const dy = (cfg.h - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const uri = canvas.toDataURL("image/jpeg", cfg.q);
    if (uri.length <= maxBytes) {
      return uri;
    }
  }
  return null;
}

export function ExamCoverPicker({
  value,
  onChange,
  onQuickSave,
  quickSaving = false,
  title,
  subject,
  revealMode,
  isMiniTest,
  disabled = false,
}: ExamCoverPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [quickSavedNote, setQuickSavedNote] = useState("");

  const effectivePreview = resolveExamCoverUrl({
    coverImageUrl: value,
    title,
    subject,
    revealMode,
    isMiniTest,
  });

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || disabled) return;
    setUploadError("");
    setQuickSavedNote("");

    const isSvg =
      file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    const looksLikeImage =
      (file.type.startsWith("image/") && !isSvg) ||
      (!file.type && ACCEPTED_IMAGE_EXT_RE.test(file.name));

    if (!looksLikeImage || isSvg) {
      setUploadError(
        "Vui lòng chọn ảnh PNG, JPG, JPEG hoặc WebP hợp lệ (không dùng SVG)."
      );
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError("Ảnh gốc tải lên tối đa 20 MB.");
      return;
    }

    setProcessing(true);
    const reader = new FileReader();
    reader.onerror = () => {
      setProcessing(false);
      setUploadError("Không thể đọc tệp ảnh từ máy. Vui lòng thử ảnh khác.");
    };
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        try {
          const dataUri = encodeCanvasUnderLimit(img);
          if (!dataUri) {
            setUploadError(
              "Ảnh sau khi tối ưu vẫn vượt kích thước cho phép, vui lòng chọn ảnh khác."
            );
            return;
          }
          onChange(dataUri);
        } catch {
          setUploadError("Không thể xử lý ảnh trên trình duyệt.");
        } finally {
          setProcessing(false);
        }
      };
      img.onerror = () => {
        setProcessing(false);
        setUploadError(
          "Trình duyệt không giải mã được tệp ảnh này (thử lưu sang JPG hoặc PNG)."
        );
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  async function triggerQuickSave() {
    if (!onQuickSave || disabled || processing || quickSaving) return;
    setUploadError("");
    setQuickSavedNote("");
    const ok = await onQuickSave(value);
    if (ok) {
      setQuickSavedNote("Đã lưu ảnh bìa");
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <ImagePlus className="h-4 w-4 text-blue-600" />
            <span>Ảnh bìa bài kiểm tra (hiển thị ở trang chủ, lớp &amp; bài kiểm tra sinh viên)</span>
          </label>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Chọn mẫu chủ đề có sẵn hoặc tải ảnh riêng từ máy (tự nén &amp; căn khung 2:1). Nếu để mặc định, hệ thống tự chọn ảnh theo nội dung bài.
          </p>
        </div>

        {!disabled && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.jfif,image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing || quickSaving}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-60"
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{processing ? "Đang tối ưu ảnh..." : "Tải ảnh lên"}</span>
            </button>
            <button
              type="button"
              disabled={processing || quickSaving}
              onClick={() => {
                setUploadError("");
                setQuickSavedNote("");
                onChange(null);
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                !value
                  ? "border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-blue-300"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {value ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              )}
              <span>Tự động theo bài</span>
            </button>
            {onQuickSave && (
              <button
                type="button"
                data-testid="quick-save-cover-btn"
                disabled={processing || quickSaving}
                onClick={() => void triggerQuickSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-60"
              >
                {quickSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{quickSaving ? "Đang lưu ảnh..." : "Lưu ảnh bìa"}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {uploadError && (
        <p className="text-xs font-semibold text-red-600">{uploadError}</p>
      )}
      {quickSavedNote && !uploadError && (
        <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>{quickSavedNote}</span>
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-[240px_1fr] items-start">
        <div className="relative aspect-[2/1] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-2xs">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={effectivePreview}
            alt="Xem trước ảnh bìa bài kiểm tra"
            className="h-full w-full object-cover"
          />
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            <Sparkles className="h-3 w-3 text-amber-300" />
            {value ? "Ảnh đã chọn" : "Tự động theo bài"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {EXAM_COVER_PRESETS.map((preset) => {
            const active = value === preset.url;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled || quickSaving}
                onClick={() => {
                  setUploadError("");
                  setQuickSavedNote("");
                  onChange(preset.url);
                }}
                title={preset.label}
                className={`group overflow-hidden rounded-lg border text-left transition ${
                  active
                    ? "border-blue-600 ring-2 ring-blue-300"
                    : "border-slate-200 hover:border-blue-300"
                } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <div className="aspect-[2/1] w-full overflow-hidden bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </div>
                <div className="bg-white px-2 py-1.5 text-[11px] font-semibold leading-snug text-slate-700 line-clamp-2 min-h-[2.4em]">
                  {preset.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
