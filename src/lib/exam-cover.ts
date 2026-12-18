export const EXAM_COVER_PRESETS = [
  {
    id: "english",
    label: "Tiếng Anh tổng hợp",
    url: "/images/exam-covers/cover-english.svg",
  },
  {
    id: "vocabulary",
    label: "Ôn tập & Từ vựng",
    url: "/images/exam-covers/cover-vocabulary.svg",
  },
  {
    id: "listening",
    label: "Luyện nghe (Listening)",
    url: "/images/exam-covers/cover-listening.svg",
  },
  {
    id: "grammar",
    label: "Ngữ pháp & Unit",
    url: "/images/exam-covers/cover-grammar.svg",
  },
  {
    id: "writing",
    label: "Tự luận & Mini Test",
    url: "/images/exam-covers/cover-writing.svg",
  },
  {
    id: "exam",
    label: "Kiểm tra chặt / Cuối kỳ",
    url: "/images/exam-covers/cover-exam.svg",
  },
] as const;

const PRESET_COVER_SET = new Set<string>(
  EXAM_COVER_PRESETS.map((p) => p.url)
);
const SAFE_COVER_DATA_URI =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,([A-Za-z0-9+/=]+)$/i;
const MAX_COVER_DATA_URI_LENGTH = 600_000;

export function isPresetExamCoverUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return PRESET_COVER_SET.has(raw.trim());
}

export function isCustomExamCoverDataUri(
  raw: string | null | undefined
): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  return (
    trimmed.length <= MAX_COVER_DATA_URI_LENGTH &&
    SAFE_COVER_DATA_URI.test(trimmed)
  );
}

export function parseExamCoverDataUri(raw: string | null | undefined): {
  mimeType: string;
  buffer: Buffer;
} | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length > MAX_COVER_DATA_URI_LENGTH) return null;
  const match = SAFE_COVER_DATA_URI.exec(trimmed);
  if (!match) return null;
  const ext = match[1].toLowerCase();
  const mimeType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  try {
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length === 0) return null;
    return { mimeType, buffer };
  } catch {
    return null;
  }
}

export function buildPublicExamCoverApiUrl(
  examId: string,
  updatedAt?: Date | string | null
): string {
  const safeId = encodeURIComponent(examId);
  if (!updatedAt) return `/api/public/exam-cover/${safeId}`;
  const ts =
    updatedAt instanceof Date
      ? updatedAt.getTime()
      : new Date(updatedAt).getTime();
  return Number.isFinite(ts)
    ? `/api/public/exam-cover/${safeId}?v=${ts}`
    : `/api/public/exam-cover/${safeId}`;
}

/**
 * Xác thực & chuẩn hóa ảnh bìa bài kiểm tra chống XSS/tracking URL ngoài:
 * chỉ chấp nhận null, preset trong /images/exam-covers/ hoặc ảnh raster base64 hợp lệ.
 */
export function sanitizeExamCoverInput(
  raw: string | null | undefined
): { valid: boolean; value?: string | null } {
  if (raw === undefined) return { valid: true, value: undefined };
  if (raw === null) return { valid: true, value: null };
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  if (PRESET_COVER_SET.has(trimmed)) {
    return { valid: true, value: trimmed };
  }
  if (
    trimmed.length <= MAX_COVER_DATA_URI_LENGTH &&
    SAFE_COVER_DATA_URI.test(trimmed)
  ) {
    return { valid: true, value: trimmed };
  }
  return { valid: false };
}

/**
 * Tự chọn ảnh bìa mặc định theo chế độ/tiêu đề/môn học nếu bài chưa gắn ảnh bìa riêng.
 * Khi có `examId` và bài dùng ảnh tải lên riêng (data URI), chuyển sang endpoint ảnh công khai gọn nhẹ
 * để không làm phình HTML và không vượt trần bộ nhớ đệm.
 */
export function resolveExamCoverUrl(params: {
  examId?: string;
  updatedAt?: Date | string | null;
  coverImageUrl?: string | null;
  title?: string;
  subject?: string;
  revealMode?: string;
  isMiniTest?: boolean;
}): string {
  const checked = sanitizeExamCoverInput(params.coverImageUrl);
  if (checked.valid && checked.value) {
    if (params.examId && isCustomExamCoverDataUri(checked.value)) {
      return buildPublicExamCoverApiUrl(params.examId, params.updatedAt);
    }
    return checked.value;
  }

  const hay = `${params.title || ""} ${params.subject || ""}`.toLowerCase();
  if (
    hay.includes("listening") ||
    hay.includes("nghe") ||
    hay.includes("audio") ||
    hay.includes("mp3")
  ) {
    return "/images/exam-covers/cover-listening.svg";
  }
  if (
    params.revealMode === "EXAM_AFTER_CLOSE" ||
    hay.includes("kiểm tra chặt") ||
    hay.includes("kiem tra chat") ||
    hay.includes("cuối kỳ") ||
    hay.includes("cuoi ky") ||
    hay.includes("cuối kì") ||
    hay.includes("cuoi ki") ||
    hay.includes("giữa kỳ") ||
    hay.includes("giua ky") ||
    hay.includes("giữa kì") ||
    hay.includes("giua ki") ||
    hay.includes("final") ||
    hay.includes("midterm")
  ) {
    return "/images/exam-covers/cover-exam.svg";
  }
  if (
    params.isMiniTest ||
    hay.includes("mini test") ||
    hay.includes("minitest") ||
    hay.includes("writing") ||
    hay.includes("essay") ||
    hay.includes("tự luận") ||
    hay.includes("tu luan") ||
    hay.includes("viết")
  ) {
    return "/images/exam-covers/cover-writing.svg";
  }
  if (
    hay.includes("grammar") ||
    hay.includes("ngữ pháp") ||
    hay.includes("ngu phap") ||
    /\bunit\b/i.test(hay) ||
    /\bunit\s*\d+/i.test(hay)
  ) {
    return "/images/exam-covers/cover-grammar.svg";
  }
  if (
    hay.includes("vocabulary") ||
    hay.includes("vocab") ||
    hay.includes("từ vựng") ||
    hay.includes("tu vung") ||
    hay.includes("ôn tập") ||
    hay.includes("on tap") ||
    hay.includes("review") ||
    params.revealMode === "PRACTICE_IMMEDIATE"
  ) {
    return "/images/exam-covers/cover-vocabulary.svg";
  }
  return "/images/exam-covers/cover-english.svg";
}
