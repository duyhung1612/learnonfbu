import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getTodayVietnamDateKey } from "./dashboard-analytics";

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
  freeTeacherMaxUploadsPerDay: number;
  supportEnabled: boolean;
  supportDisplayName: string;
  supportMessengerUrl: string;
  supportZaloPhone: string;
  supportBankInfo: string;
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
  freeTeacherMaxUploadsPerDay: 5,
  supportEnabled: true,
  supportDisplayName: DEFAULT_SUPPORT_DISPLAY_NAME,
  supportMessengerUrl: DEFAULT_SUPPORT_MESSENGER_URL,
  supportZaloPhone: DEFAULT_SUPPORT_ZALO_PHONE,
  supportBankInfo: "",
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
      freeTeacherMaxUploadsPerDay: row.freeTeacherMaxUploadsPerDay,
      supportEnabled: row.supportEnabled,
      supportDisplayName:
        row.supportDisplayName?.trim() || DEFAULT_SUPPORT_DISPLAY_NAME,
      supportMessengerUrl:
        row.supportMessengerUrl?.trim() || DEFAULT_SUPPORT_MESSENGER_URL,
      supportZaloPhone:
        row.supportZaloPhone?.trim() || DEFAULT_SUPPORT_ZALO_PHONE,
      supportBankInfo: row.supportBankInfo?.trim() || "",
    };
  },
  ["app-settings-default"],
  { revalidate: 60, tags: ["app-settings"] }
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
