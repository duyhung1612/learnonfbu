import { AttemptStatus, RevealMode } from "@prisma/client";

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds < 0) {
    return "00:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function calculateScore10(correctCount: number, totalQuestions: number): number {
  if (totalQuestions <= 0) return 0;
  return Math.round((correctCount / totalQuestions) * 10 * 100) / 100;
}

export function canRevealFullResult(params: {
  revealMode: RevealMode;
  attemptStatus: AttemptStatus;
  examCloseAt: Date | null;
  now?: Date;
}): boolean {
  if (params.attemptStatus === "IN_PROGRESS") {
    return false;
  }
  if (params.revealMode === "EXAM_AFTER_CLOSE" && params.examCloseAt) {
    const now = params.now ?? new Date();
    return now >= params.examCloseAt;
  }
  return true;
}
