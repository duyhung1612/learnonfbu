"use client";

import {
  Headphones,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { CHOICE_LABELS, ChoiceLabel, ParsedQuestion } from "@/lib/parsers/types";

export interface ListeningAudioRef {
  audioFileKey: string;
  audioFileName: string;
  audioFileSize: number | null;
  audioMimeType: string | null;
}

export interface ListeningImageRef {
  imageFileKey: string;
  imageFileName: string;
  imageFileSize: number | null;
  imageMimeType: string | null;
}

export function ListeningMediaEditor(props: {
  questionNumber: number;
  question: ParsedQuestion;
  disabled?: boolean;
  uploadingAudio?: boolean;
  uploadingImage?: boolean;
  existingAudios: ListeningAudioRef[];
  existingImages: ListeningImageRef[];
  onUploadAudio: (file: File | null) => void;
  onSelectExistingAudio: (asset: ListeningAudioRef) => void;
  onRemoveAudio: () => void;
  onApplyAudioToEmpty?: () => void;
  onApplyAudioToAll?: () => void;
  onUploadImage: (file: File | null) => void;
  onSelectExistingImage: (asset: ListeningImageRef) => void;
  onRemoveImage: () => void;
  onApplyImageToEmpty?: () => void;
  onPickCorrectOption?: (label: ChoiceLabel) => void;
}) {
  const q = props.question;
  const isOddQuestion = props.questionNumber % 2 === 1;

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {/* Khối 1: File âm thanh */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
            <Headphones className="h-4 w-4 shrink-0 text-indigo-700" />
            <span>1. File nghe (.mp3, .wav, .m4a · tối đa 15 MB)</span>
          </div>

          {!props.disabled && q.audioFileKey && (
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                <RefreshCw className="h-3 w-3" />
                <span>Thay audio</span>
                <input
                  type="file"
                  accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
                  className="hidden"
                  onChange={(e) => {
                    props.onUploadAudio(e.target.files?.[0] || null);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={props.onRemoveAudio}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>Xóa</span>
              </button>
            </div>
          )}
        </div>

        {props.uploadingAudio ? (
          <div className="flex items-center gap-2 py-3 text-xs font-medium text-indigo-800">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Đang tải file âm thanh lên hệ thống...</span>
          </div>
        ) : q.audioFileKey ? (
          <div className="space-y-2">
            <div className="text-xs font-medium text-indigo-900 break-all">
              Audio:{" "}
              <code className="font-mono font-bold">{q.audioFileName}</code>
              {q.audioFileSize
                ? ` (${(q.audioFileSize / 1024).toFixed(1)} KB)`
                : ""}
            </div>
            <audio
              controls
              preload="metadata"
              src={`/api/audio?key=${encodeURIComponent(q.audioFileKey)}`}
              className="h-9 w-full"
            />
            {!props.disabled && (props.onApplyAudioToEmpty || props.onApplyAudioToAll) && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {props.onApplyAudioToEmpty && (
                  <button
                    type="button"
                    onClick={props.onApplyAudioToEmpty}
                    className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
                  >
                    Gắn cho câu Nghe chưa có file
                  </button>
                )}
                {props.onApplyAudioToAll && (
                  <button
                    type="button"
                    onClick={props.onApplyAudioToAll}
                    className="rounded-lg border border-indigo-300 bg-indigo-100/70 px-2.5 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-200/70"
                  >
                    Dùng chung cho tất cả câu Nghe
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {q.audioFileName && (
              <div className="text-[11px] font-medium text-amber-800">
                Gợi ý từ file đề:{" "}
                <code className="font-mono font-bold">{q.audioFileName}</code>{" "}
                (chưa có file âm thanh thật)
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {!props.disabled && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Chọn file nghe (.mp3 / .wav / .m4a)</span>
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
                    className="hidden"
                    onChange={(e) => {
                      props.onUploadAudio(e.target.files?.[0] || null);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              )}

              {!props.disabled && props.existingAudios.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const picked = props.existingAudios.find(
                      (a) => a.audioFileKey === e.target.value
                    );
                    if (picked) props.onSelectExistingAudio(picked);
                    e.currentTarget.value = "";
                  }}
                  className="max-w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-medium text-indigo-900 outline-none"
                >
                  <option value="">-- Hoặc dùng lại audio có sẵn --</option>
                  {props.existingAudios.map((a) => (
                    <option key={a.audioFileKey} value={a.audioFileKey}>
                      Dùng lại: {a.audioFileName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Khối 2: Ảnh minh họa mô tả tranh (Picture Description) */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-950">
            <ImageIcon className="h-4 w-4 shrink-0 text-sky-700" />
            <span>2. Ảnh câu nghe (.png, .jpg, .webp · tối đa 5 MB)</span>
          </div>

          {!props.disabled && q.imageFileKey && (
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                <RefreshCw className="h-3 w-3" />
                <span>Đổi ảnh</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    props.onUploadImage(e.target.files?.[0] || null);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={props.onRemoveImage}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>Xóa ảnh</span>
              </button>
            </div>
          )}
        </div>

        {props.uploadingImage ? (
          <div className="flex items-center gap-2 py-3 text-xs font-medium text-sky-800">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Đang tải ảnh lên hệ thống...</span>
          </div>
        ) : q.imageFileKey ? (
          <div className="space-y-2">
            {/* Preview theo form mẫu Picture Description (luân phiên trái/phải câu lẻ - câu chẵn) */}
            <div className="rounded-lg border border-sky-200 bg-white p-2.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wide text-sky-800">
                <span>Mẫu hiển thị sinh viên (Picture Description)</span>
                <span className="font-mono font-normal text-slate-500">
                  {q.imageFileName}
                </span>
              </div>
              <div className="grid items-center gap-3 sm:grid-cols-2">
                <div className={isOddQuestion ? "sm:order-1" : "sm:order-2"}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/question-image?key=${encodeURIComponent(
                      q.imageFileKey
                    )}`}
                    alt={q.imageFileName || `Ảnh câu ${props.questionNumber}`}
                    className="h-32 w-full rounded-lg border border-slate-200 bg-slate-100 object-contain"
                  />
                </div>
                <div
                  className={`flex flex-col items-start gap-2 ${
                    isOddQuestion ? "sm:order-2" : "sm:order-1"
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-700">
                    {props.questionNumber}. Chọn đáp án đúng trên mẫu:
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {CHOICE_LABELS.map((lbl) => {
                      const active = q.correctOption === lbl;
                      return (
                        <button
                          key={lbl}
                          type="button"
                          disabled={props.disabled}
                          onClick={() => props.onPickCorrectOption?.(lbl)}
                          title={`Chọn (${lbl}) là đáp án đúng`}
                          className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold transition ${
                            active
                              ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                              : "border-slate-300 bg-slate-50 text-slate-700 hover:border-sky-500 hover:bg-sky-50"
                          } disabled:cursor-default`}
                        >
                          ({lbl})
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Khi đã có ảnh, giáo viên không bắt buộc gõ chữ cho (A)–(D) — chỉ cần chấm chọn đáp án đúng.
                  </div>
                </div>
              </div>
            </div>

            {!props.disabled && props.onApplyImageToEmpty && (
              <button
                type="button"
                onClick={props.onApplyImageToEmpty}
                className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
              >
                Gắn ảnh này cho các câu Nghe chưa có ảnh
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-[11px] text-slate-600">
              Dành cho câu nghe mô tả tranh (giống dạng{" "}
              <strong>1. [Ảnh] (A) (B) (C) (D)</strong>). Tải ảnh riêng cho câu này nếu cần:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!props.disabled && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-800">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Tải ảnh câu nghe (.png / .jpg / .webp)</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      props.onUploadImage(e.target.files?.[0] || null);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              )}

              {!props.disabled && props.existingImages.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const picked = props.existingImages.find(
                      (img) => img.imageFileKey === e.target.value
                    );
                    if (picked) props.onSelectExistingImage(picked);
                    e.currentTarget.value = "";
                  }}
                  className="max-w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-900 outline-none"
                >
                  <option value="">-- Hoặc dùng lại ảnh có sẵn --</option>
                  {props.existingImages.map((img) => (
                    <option key={img.imageFileKey} value={img.imageFileKey}>
                      Dùng lại: {img.imageFileName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
