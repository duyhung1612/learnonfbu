"use client";

import { useRef, useState } from "react";
import { ImagePlus, Sparkles, Upload, X } from "lucide-react";
import { EXAM_COVER_PRESETS, resolveExamCoverUrl } from "@/lib/exam-cover";

interface ExamCoverPickerProps {
  value: string | null;
  onChange: (nextUrl: string | null) => void;
  title?: string;
  subject?: string;
  revealMode?: string;
  isMiniTest?: boolean;
  disabled?: boolean;
}

export function ExamCoverPicker({
  value,
  onChange,
  title,
  subject,
  revealMode,
  isMiniTest,
  disabled = false,
}: ExamCoverPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState("");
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

    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      setUploadError("Vui lòng chọn ảnh PNG, JPG hoặc WebP hợp lệ.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Ảnh tải lên tối đa 5 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const targetW = 760;
        const targetH = 380;
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Cắt cover tỷ lệ 2:1 vừa khung ảnh bìa bài kiểm tra
        const scale = Math.max(targetW / img.width, targetH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (targetW - drawW) / 2;
        const dy = (targetH - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        const dataUri = canvas.toDataURL("image/jpeg", 0.84);
        if (dataUri.length > 520_000) {
          setUploadError("Ảnh sau nén vẫn quá lớn, vui lòng chọn ảnh nhẹ hơn.");
          return;
        }
        onChange(dataUri);
      };
      img.onerror = () => {
        setUploadError("Không đọc được tệp hình ảnh này.");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <ImagePlus className="h-4 w-4 text-blue-600" />
            <span>Ảnh bìa bài kiểm tra (hiển thị trên giao diện học sinh)</span>
          </label>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Chọn mẫu chủ đề có sẵn hoặc tải ảnh riêng từ máy (tự căn khung 2:1). Nếu để mặc định, hệ thống tự chọn ảnh theo nội dung bài.
          </p>
        </div>

        {!disabled && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Tải ảnh lên</span>
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  setUploadError("");
                  onChange(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
                <span>Dùng mặc định</span>
              </button>
            )}
          </div>
        )}
      </div>

      {uploadError && (
        <p className="text-xs font-semibold text-red-600">{uploadError}</p>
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

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {EXAM_COVER_PRESETS.map((preset) => {
            const active = value === preset.url;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setUploadError("");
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
                <div className="truncate bg-white px-1.5 py-1 text-[10px] font-semibold text-slate-700">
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
