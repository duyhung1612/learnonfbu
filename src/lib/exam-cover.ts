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
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_COVER_DATA_URI_LENGTH = 550_000;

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
 */
export function resolveExamCoverUrl(params: {
  coverImageUrl?: string | null;
  title?: string;
  subject?: string;
  revealMode?: string;
  isMiniTest?: boolean;
}): string {
  const checked = sanitizeExamCoverInput(params.coverImageUrl);
  if (checked.valid && checked.value) {
    return checked.value;
  }

  const hay = `${params.title || ""} ${params.subject || ""}`.toLowerCase();
  if (
    hay.includes("listening") ||
    hay.includes("nghe") ||
    hay.includes("audio")
  ) {
    return "/images/exam-covers/cover-listening.svg";
  }
  if (params.revealMode === "EXAM_AFTER_CLOSE") {
    return "/images/exam-covers/cover-exam.svg";
  }
  if (params.revealMode === "PRACTICE_IMMEDIATE") {
    return "/images/exam-covers/cover-vocabulary.svg";
  }
  if (params.isMiniTest || hay.includes("writing") || hay.includes("essay")) {
    return "/images/exam-covers/cover-writing.svg";
  }
  if (hay.includes("unit") || hay.includes("grammar") || hay.includes("review")) {
    return "/images/exam-covers/cover-grammar.svg";
  }
  return "/images/exam-covers/cover-english.svg";
}
