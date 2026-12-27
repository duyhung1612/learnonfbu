import type { ClassCardThemeConfig } from "./class-card-theme";
import type { LeaderboardThemeConfig } from "./leaderboard-theme";

export const SUPPORTED_LANGUAGES = [
  "Tiếng Anh",
  "Tiếng Hàn",
  "Tiếng Trung",
  "Khác",
] as const;

export const DEFAULT_TEACHER_NOTE =
  "Các em thân mến! Học ngoại ngữ không phải là cuộc chạy đua xem ai thông minh hơn mà là hành trình kiên trì mỗi ngày một chút. Chỉ cần các em nghe một đoạn ngắn, ôn vài câu trắc nghiệm hay viết lại một câu hoàn chỉnh mỗi ngày — Cây Tri Thức của các em sẽ lớn lên từng ngày và Bảng Phong Thần luôn chào đón những bạn chăm chỉ nhất!";

export const DEFAULT_SUPPORT_DISPLAY_NAME = "CSKH Learn on FBU";
export const DEFAULT_SUPPORT_MESSENGER_URL =
  "https://www.facebook.com/nguyendhung.1612";
export const DEFAULT_SUPPORT_ZALO_PHONE = "0356458178";

export interface AppSettingValues {
  top1BonusPoints: number;
  top2BonusPoints: number;
  top3BonusPoints: number;
  teacherNote: string;
  premiumEnabled: boolean;
  christmasThemeEnabled: boolean;
  colorThemeEnabled: boolean;
  freeStudentMaxScore: number;
  freeStudentDailyMaxAttempts: number;
  premiumStudentDailyMaxAttempts: number;
  freeTeacherMaxUploadsPerDay: number;
  supportEnabled: boolean;
  supportDisplayName: string;
  supportMessengerUrl: string;
  supportZaloPhone: string;
  supportBankInfo: string;
  googleFormAutoCreateEnabled: boolean;
  googleFormAutoPausedAt: string | null;
  googleFormAutoPauseReason: string | null;
  classCardThemeGlobal: ClassCardThemeConfig | null;
  leaderboardTheme: LeaderboardThemeConfig | null;
  profileCheckEnabled: boolean;
  profileCheckVersion: number;
  profileCheckStartedAt: string | null;
  sloganEnabled: boolean;
  sloganSpeedSeconds: number;
}

