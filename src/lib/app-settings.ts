import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";
import { getTodayVietnamDateKey } from "./dashboard-analytics";
import {
  sanitizeClassCardThemeConfig,
  type ClassCardThemeConfig,
} from "./class-card-theme";
import {
  sanitizeLeaderboardThemeConfig,
  type LeaderboardThemeConfig,
} from "./leaderboard-theme";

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

const DEFAULT_APP_SETTINGS: AppSettingValues = {
  top1BonusPoints: 5,
  top2BonusPoints: 3,
  top3BonusPoints: 2,
  teacherNote: DEFAULT_TEACHER_NOTE,
  premiumEnabled: false,
  christmasThemeEnabled: true,
  colorThemeEnabled: true,
  freeStudentMaxScore: 10,
  freeStudentDailyMaxAttempts: 3,
  premiumStudentDailyMaxAttempts: 20,
  freeTeacherMaxUploadsPerDay: 5,
  supportEnabled: true,
  supportDisplayName: DEFAULT_SUPPORT_DISPLAY_NAME,
  supportMessengerUrl: DEFAULT_SUPPORT_MESSENGER_URL,
  supportZaloPhone: DEFAULT_SUPPORT_ZALO_PHONE,
  supportBankInfo: "",
  googleFormAutoCreateEnabled: true,
  googleFormAutoPausedAt: null,
  googleFormAutoPauseReason: null,
  classCardThemeGlobal: null,
  leaderboardTheme: null,
  profileCheckEnabled: true,
  profileCheckVersion: 1,
  profileCheckStartedAt: null,
  sloganEnabled: true,
  sloganSpeedSeconds: 34,
};

const fetchCachedAppSettings = unstable_cache(
  async (): Promise<AppSettingValues> => {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
    });
    if (!row) {
      return DEFAULT_APP_SETTINGS;
    }
    return {
      top1BonusPoints: row.top1BonusPoints,
      top2BonusPoints: row.top2BonusPoints,
      top3BonusPoints: row.top3BonusPoints,
      teacherNote: row.teacherNote || DEFAULT_TEACHER_NOTE,
      premiumEnabled: row.premiumEnabled,
      christmasThemeEnabled: row.christmasThemeEnabled,
      colorThemeEnabled: row.colorThemeEnabled,
      freeStudentMaxScore: row.freeStudentMaxScore,
      freeStudentDailyMaxAttempts:
        row.freeStudentDailyMaxAttempts >= 1
          ? row.freeStudentDailyMaxAttempts
          : 3,
      premiumStudentDailyMaxAttempts:
        row.premiumStudentDailyMaxAttempts >= 1
          ? row.premiumStudentDailyMaxAttempts
          : 20,
      freeTeacherMaxUploadsPerDay: row.freeTeacherMaxUploadsPerDay,
      supportEnabled: row.supportEnabled,
      supportDisplayName:
        row.supportDisplayName?.trim() || DEFAULT_SUPPORT_DISPLAY_NAME,
      supportMessengerUrl:
        row.supportMessengerUrl?.trim() || DEFAULT_SUPPORT_MESSENGER_URL,
      supportZaloPhone:
        row.supportZaloPhone?.trim() || DEFAULT_SUPPORT_ZALO_PHONE,
      supportBankInfo: row.supportBankInfo?.trim() || "",
      googleFormAutoCreateEnabled: row.googleFormAutoCreateEnabled,
      googleFormAutoPausedAt: row.googleFormAutoPausedAt
        ? row.googleFormAutoPausedAt.toISOString()
        : null,
      googleFormAutoPauseReason: row.googleFormAutoPauseReason?.trim() || null,
      classCardThemeGlobal: sanitizeClassCardThemeConfig(
        row.classCardThemeGlobal
      ),
      leaderboardTheme: sanitizeLeaderboardThemeConfig(
        row.leaderboardTheme
      ),
      profileCheckEnabled: row.profileCheckEnabled,
      profileCheckVersion: row.profileCheckVersion,
      profileCheckStartedAt: row.profileCheckStartedAt
        ? row.profileCheckStartedAt.toISOString()
        : null,
      sloganEnabled: row.sloganEnabled ?? true,
      sloganSpeedSeconds: Math.min(90, Math.max(12, row.sloganSpeedSeconds ?? 34)),
    };
  },
  ["app-settings-default-v6"],
  {
    revalidate: CACHE_TTL_SECONDS.appSettings,
    tags: [CACHE_TAGS.appSettings],
  }
);

export async function getAppSettings(): Promise<AppSettingValues> {
  try {
    return await fetchCachedAppSettings();
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function getStartOfTodayVietnamUtc(): Date {
  const todayKey = getTodayVietnamDateKey();
  return new Date(`${todayKey}T00:00:00+07:00`);
}

/**
 * Đọc trực tiếp trạng thái đợt kiểm tra thông tin cá nhân từ DB (không qua cache)
 * để khi sinh viên bấm lưu/xác nhận hoặc Admin bật đợt mới luôn khớp tuyệt đối.
 */
export async function getProfileCheckState(): Promise<{
  enabled: boolean;
  version: number;
  startedAt: string | null;
}> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: {
        profileCheckEnabled: true,
        profileCheckVersion: true,
        profileCheckStartedAt: true,
      },
    });
    if (!row) {
      return { enabled: true, version: 1, startedAt: null };
    }
    return {
      enabled: row.profileCheckEnabled,
      version: Math.max(1, row.profileCheckVersion || 1),
      startedAt: row.profileCheckStartedAt
        ? row.profileCheckStartedAt.toISOString()
        : null,
    };
  } catch {
    return { enabled: true, version: 1, startedAt: null };
  }
}

const fetchCachedProfileCheckCampaignStats = unstable_cache(
  async (safeVersion: number) => {
    const [totalActiveStudents, verifiedActiveStudents] = await Promise.all([
      prisma.user.count({
        where: { role: "STUDENT", status: "ACTIVE" },
      }),
      prisma.user.count({
        where: {
          role: "STUDENT",
          status: "ACTIVE",
          profileVerifiedVersion: { gte: safeVersion },
        },
      }),
    ]);
    return {
      totalActiveStudents,
      verifiedActiveStudents,
      pendingActiveStudents: Math.max(
        0,
        totalActiveStudents - verifiedActiveStudents
      ),
    };
  },
  ["profile-check-campaign-stats-v1"],
  {
    revalidate: 60,
    tags: [CACHE_TAGS.studentStatusCounts],
  }
);

export async function getProfileCheckCampaignStats(version: number): Promise<{
  totalActiveStudents: number;
  verifiedActiveStudents: number;
  pendingActiveStudents: number;
}> {
  const safeVersion = Math.max(1, Math.floor(version || 1));
  return fetchCachedProfileCheckCampaignStats(safeVersion);
}

/**
 * Đọc trực tiếp trạng thái bật/tạm dừng Google Form từ DB (không qua cache 60s)
 * để nút tạm dừng/bật lại của Admin và cơ chế tự tạm dừng khi spam có hiệu lực ngay lập tức.
 */
export async function getGoogleFormProtectionState(): Promise<{
  enabled: boolean;
  pausedAt: string | null;
  pauseReason: string | null;
}> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: {
        googleFormAutoCreateEnabled: true,
        googleFormAutoPausedAt: true,
        googleFormAutoPauseReason: true,
      },
    });
    if (!row) {
      return { enabled: true, pausedAt: null, pauseReason: null };
    }
    return {
      enabled: row.googleFormAutoCreateEnabled,
      pausedAt: row.googleFormAutoPausedAt
        ? row.googleFormAutoPausedAt.toISOString()
        : null,
      pauseReason: row.googleFormAutoPauseReason?.trim() || null,
    };
  } catch {
    return { enabled: true, pausedAt: null, pauseReason: null };
  }
}
