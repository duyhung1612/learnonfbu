export type RevealModeKey =
  | "PRACTICE_IMMEDIATE"
  | "EXAM_AFTER_SUBMIT"
  | "EXAM_AFTER_CLOSE";

export type StudentTodoBucket = "DO_NOW" | "IN_PROGRESS" | "UPCOMING" | "DONE" | "CLOSED";

export function getRevealModeMeta(revealMode: string): {
  key: RevealModeKey;
  shortLabel: string;
  fullLabel: string;
  description: string;
  badgeTone: string;
} {
  if (revealMode === "PRACTICE_IMMEDIATE") {
    return {
      key: "PRACTICE_IMMEDIATE",
      shortLabel: "Ôn tập",
      fullLabel: "Ôn tập — Hiện ngay từng câu",
      description:
        "Chọn xong 1 câu sẽ hiện ngay Đúng/Sai và giải thích (và khóa đáp án câu đó).",
      badgeTone: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (revealMode === "EXAM_AFTER_CLOSE") {
    return {
      key: "EXAM_AFTER_CLOSE",
      shortLabel: "Kiểm tra chặt",
      fullLabel: "Kiểm tra chặt — Sau giờ đóng bài",
      description:
        "Nộp xong biết điểm; đáp án đúng và giải thích chỉ mở sau giờ đóng bài.",
      badgeTone: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  return {
    key: "EXAM_AFTER_SUBMIT",
    shortLabel: "Bài kiểm tra",
    fullLabel: "Kiểm tra — Sau khi nộp bài",
    description:
      "Đồng hồ đếm ngược, nộp xong mới hiển thị đáp án đúng và giải thích.",
    badgeTone: "bg-blue-50 text-blue-700 border-blue-200",
  };
}

export function getAntiCheatModeLabel(antiCheatMode: string): string {
  if (antiCheatMode === "AUTO_SUBMIT_3") {
    return "Tự động nộp sau 3 lần chuyển tab";
  }
  if (antiCheatMode === "OFF") {
    return "Tắt phát hiện chuyển tab";
  }
  return "Chỉ cảnh báo & ghi nhận số lần";
}

export function getExamPublishStatusLabel(params: {
  status: string;
  openAt: Date | string | null;
  closeAt: Date | string | null;
  now?: Date;
}): {
  label: string;
  tone: string;
  isUpcoming: boolean;
  isClosed: boolean;
} {
  const now = params.now ?? new Date();
  const openDt = params.openAt ? new Date(params.openAt) : null;
  const closeDt = params.closeAt ? new Date(params.closeAt) : null;
  const isUpcoming = Boolean(openDt && now < openDt);
  const isClosedByTime = Boolean(closeDt && now >= closeDt);
  const isClosed = params.status === "CLOSED" || isClosedByTime;

  if (params.status === "DRAFT") {
    return {
      label: "Bản nháp",
      tone: "bg-slate-100 text-slate-700 border-slate-200",
      isUpcoming: false,
      isClosed: false,
    };
  }
  if (isClosed) {
    return {
      label: "Đã đóng",
      tone: "bg-slate-200 text-slate-700 border-slate-300",
      isUpcoming: false,
      isClosed: true,
    };
  }
  if (isUpcoming) {
    return {
      label: "Sắp mở",
      tone: "bg-amber-50 text-amber-800 border-amber-200",
      isUpcoming: true,
      isClosed: false,
    };
  }
  return {
    label: "Đã xuất bản (đang mở)",
    tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
    isUpcoming: false,
    isClosed: false,
  };
}

export function resolveStudentTodoBucket(params: {
  isUpcoming: boolean;
  isClosed: boolean;
  hasActiveAttempt: boolean;
  submittedCount: number;
  maxAttempts: number;
}): StudentTodoBucket {
  if (params.isUpcoming && !params.isClosed) return "UPCOMING";
  if (params.isClosed) {
    return params.submittedCount > 0 ? "DONE" : "CLOSED";
  }
  if (params.hasActiveAttempt) return "IN_PROGRESS";
  if (params.submittedCount === 0) return "DO_NOW";
  return "DONE";
}
