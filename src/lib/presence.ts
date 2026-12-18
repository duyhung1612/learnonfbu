import { Role, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

/** Khoảng thời gian không hoạt động trước khi tự chuyển Offline (2 phút cho SV/GV). */
export const ONLINE_WINDOW_MS = 2 * 60 * 1000;

/** Quản trị viên đang mở máy làm việc có cửa sổ duy trì Online 15 phút (trừ khi bấm Đăng xuất). */
export const ADMIN_ONLINE_WINDOW_MS = 15 * 60 * 1000;

/** Chu kỳ gửi nhịp hoạt động nhẹ trên trình duyệt khi tab đang mở (45 giây). */
export const HEARTBEAT_INTERVAL_MS = 45 * 1000;

export type PresenceRoleFilter = "ALL" | "STUDENT" | "TEACHER" | "ADMIN";
export type PresenceStatusFilter = "all" | "online" | "offline";

export interface AdminPresenceUserItem {
  id: string;
  fullName: string;
  username: string;
  role: Role;
  status: UserStatus;
  isPremium: boolean;
  isTestAccount: boolean;
  classes: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  isOnline: boolean;
  lastActiveAt: string | null;
  lastActivePath: string | null;
  pageLabel: string;
}

export interface AdminPresenceSummary {
  totalCount: number;
  activeCount?: number;
  pendingCount?: number;
  lockedCount?: number;
  testCount?: number;
  everActiveCount: number;
  neverActiveCount: number;
  onlineCount: number;
  offlineCount: number;
  studentOnlineCount: number;
  filteredCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  onlineWindowSeconds: number;
  serverTime: string;
}

export interface AdminPresenceSnapshot {
  summary: AdminPresenceSummary;
  classes: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  users: AdminPresenceUserItem[];
}

export function sanitizePresencePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .split("#")[0]
    .split("?")[0]
    .trim();
  if (!cleaned || !cleaned.startsWith("/")) return null;
  return cleaned.slice(0, 160);
}

export function isUserOnline(
  lastActiveAt: Date | string | null | undefined,
  lastOfflineAt?: Date | string | null,
  nowMs: number = Date.now(),
  role?: Role | string | null
): boolean {
  if (!lastActiveAt) return false;
  const activeMs =
    lastActiveAt instanceof Date
      ? lastActiveAt.getTime()
      : new Date(lastActiveAt).getTime();
  if (!Number.isFinite(activeMs)) return false;

  const windowMs = role === "ADMIN" ? ADMIN_ONLINE_WINDOW_MS : ONLINE_WINDOW_MS;
  if (nowMs - activeMs > windowMs) {
    return false;
  }

  if (lastOfflineAt) {
    const offlineMs =
      lastOfflineAt instanceof Date
        ? lastOfflineAt.getTime()
        : new Date(lastOfflineAt).getTime();
    if (Number.isFinite(offlineMs) && offlineMs >= activeMs) {
      return false;
    }
  }

  return true;
}

export function describeActivityPath(path: string | null | undefined): string {
  if (!path) return "Chưa ghi nhận";
  if (path === "/") return "Trang chủ";
  if (path === "/student") return "Trang sinh viên (Bài kiểm tra)";
  if (path.startsWith("/student/attempts/")) return "Đang làm bài kiểm tra";
  if (path.startsWith("/student/exams/")) return "Xem chi tiết bài thi";
  if (path === "/student/classes" || path.startsWith("/student/classes/")) {
    return "Không gian lớp học";
  }
  if (path === "/student/review") return "Ôn tập chống quên";
  if (path === "/student/progress") return "Tiến độ & Cây Tri Thức";
  if (path === "/student/history") return "Lịch sử làm bài";
  if (path === "/student/profile" || path === "/profile") {
    return "Hồ sơ & Cửa hàng nhân vật";
  }
  if (path === "/leaderboard") return "Bảng Phong Thần";
  if (path === "/media") return "Link giải trí";
  if (path === "/study-method") return "Cách học tiếng Anh";
  if (path === "/feedback") return "Góp ý & CSKH";
  if (path === "/account/password") return "Đổi mật khẩu / Cập nhật hồ sơ";
  if (path === "/admin/online") return "Quản trị — Theo dõi trực tuyến";
  if (path === "/admin" || path.startsWith("/admin/")) return "Trang quản trị";
  if (path === "/teacher" || path.startsWith("/teacher/")) {
    return "Trang giảng viên";
  }
  return path;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export async function loadAdminPresenceSnapshot(options?: {
  role?: PresenceRoleFilter;
  status?: PresenceStatusFilter;
  classId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminPresenceSnapshot> {
  const roleFilter: PresenceRoleFilter = options?.role ?? "STUDENT";
  const statusFilter: PresenceStatusFilter = options?.status ?? "all";
  const classIdFilter = (options?.classId ?? "").trim();
  const normalizedQuery = normalizeSearchText(options?.q ?? "");
  const pageSize = Math.min(
    100,
    Math.max(10, Math.floor(options?.pageSize ?? 25))
  );
  const requestedPage = Math.max(1, Math.floor(options?.page ?? 1));
  const nowMs = Date.now();

  const roleWhere =
    roleFilter === "ALL"
      ? { isTestAccount: false }
      : { role: roleFilter, isTestAccount: false };
  const scopedBaseWhere = classIdFilter
    ? {
        ...roleWhere,
        enrollments: { some: { classId: classIdFilter } },
      }
    : roleWhere;
  // Thống nhất toàn hệ thống: danh sách chính và tổng học viên chỉ tính tài khoản ACTIVE thật
  // (tài khoản chờ duyệt, bị khóa và TK test được đếm riêng trong phần chú thích).
  const queryWhere = {
    ...scopedBaseWhere,
    status: "ACTIVE" as const,
  };

  const needsEnrollmentsUpfront = Boolean(normalizedQuery);

  const basePresenceSelect = {
    id: true,
    fullName: true,
    username: true,
    role: true,
    status: true,
    isPremium: true,
    isTestAccount: true,
    lastActiveAt: true,
    lastActivePath: true,
    lastOfflineAt: true,
  } as const;

  const [allUsers, classes, testCount, pendingCount, lockedCount] =
    await Promise.all([
      needsEnrollmentsUpfront
        ? prisma.user.findMany({
            where: queryWhere,
            select: {
              ...basePresenceSelect,
              enrollments: {
                select: {
                  class: {
                    select: {
                      id: true,
                      code: true,
                      name: true,
                    },
                  },
                },
              },
            },
          })
        : prisma.user.findMany({
            where: queryWhere,
            select: basePresenceSelect,
          }),
      prisma.class.findMany({
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
        },
      }),
      prisma.user.count({
        where:
          roleFilter === "ALL"
            ? { isTestAccount: true }
            : { role: roleFilter, isTestAccount: true },
      }),
      prisma.user.count({
        where: { ...scopedBaseWhere, status: "PENDING" },
      }),
      prisma.user.count({
        where: { ...scopedBaseWhere, status: "LOCKED" },
      }),
    ]);

  let studentOnlineCount = 0;
  if (roleFilter === "STUDENT" || roleFilter === "ALL") {
    for (const u of allUsers) {
      if (
        u.role === "STUDENT" &&
        isUserOnline(u.lastActiveAt, u.lastOfflineAt, nowMs, u.role)
      ) {
        studentOnlineCount += 1;
      }
    }
  } else {
    const studentPresenceRows = await prisma.user.findMany({
      where: {
        role: "STUDENT",
        status: "ACTIVE",
        isTestAccount: false,
        lastActiveAt: {
          gte: new Date(nowMs - ONLINE_WINDOW_MS),
        },
      },
      select: {
        lastActiveAt: true,
        lastOfflineAt: true,
      },
    });
    for (const row of studentPresenceRows) {
      if (isUserOnline(row.lastActiveAt, row.lastOfflineAt, nowMs, "STUDENT")) {
        studentOnlineCount += 1;
      }
    }
  }

  let onlineCount = 0;
  let offlineCount = 0;
  let everActiveCount = 0;
  let neverActiveCount = 0;

  const mapped = allUsers.map((u) => {
    const online = isUserOnline(u.lastActiveAt, u.lastOfflineAt, nowMs, u.role);
    if (online) {
      onlineCount += 1;
    } else {
      offlineCount += 1;
    }
    if (u.lastActiveAt) {
      everActiveCount += 1;
    } else {
      neverActiveCount += 1;
    }
    const cleanPath = sanitizePresencePath(u.lastActivePath);
    const enrollments =
      "enrollments" in u && Array.isArray(u.enrollments) ? u.enrollments : [];
    return {
      item: {
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        role: u.role,
        status: u.status,
        isPremium: u.isPremium,
        isTestAccount: u.isTestAccount,
        classes: enrollments.map((e) => e.class),
        isOnline: online,
        lastActiveAt: u.lastActiveAt ? u.lastActiveAt.toISOString() : null,
        lastActivePath: cleanPath,
        pageLabel: describeActivityPath(cleanPath),
      } satisfies AdminPresenceUserItem,
      lastActiveMs: u.lastActiveAt ? u.lastActiveAt.getTime() : -1,
    };
  });

  const isSingleTokenQuery = Boolean(normalizedQuery) && !/\s/.test(normalizedQuery);
  const exactUsernameMatches = isSingleTokenQuery
    ? mapped.filter(
        ({ item }) => normalizeSearchText(item.username) === normalizedQuery
      )
    : [];

  const filtered = mapped.filter(({ item }) => {
    if (statusFilter === "online" && !item.isOnline) return false;
    if (statusFilter === "offline" && item.isOnline) return false;
    if (exactUsernameMatches.length > 0) {
      return normalizeSearchText(item.username) === normalizedQuery;
    }
    if (normalizedQuery) {
      const haystack = normalizeSearchText(
        `${item.fullName} ${item.username} ${item.classes
          .map((c) => `${c.code} ${c.name}`)
          .join(" ")}`
      );
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (a.item.isOnline !== b.item.isOnline) {
      return a.item.isOnline ? -1 : 1;
    }
    if (a.lastActiveMs !== b.lastActiveMs) {
      return b.lastActiveMs - a.lastActiveMs;
    }
    return a.item.fullName.localeCompare(b.item.fullName, "vi");
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageEntries = filtered.slice(pageStart, pageStart + pageSize);

  let pageUsers = pageEntries.map((entry) => entry.item);
  if (!needsEnrollmentsUpfront && pageUsers.length > 0) {
    const pageUserIds = pageUsers.map((u) => u.id);
    const enrollmentsForPage = await prisma.classEnrollment.findMany({
      where: { studentId: { in: pageUserIds } },
      select: {
        studentId: true,
        class: { select: { id: true, code: true, name: true } },
      },
    });
    const classMap = new Map<
      string,
      Array<{ id: string; code: string; name: string }>
    >();
    for (const enr of enrollmentsForPage) {
      const list = classMap.get(enr.studentId) ?? [];
      list.push(enr.class);
      classMap.set(enr.studentId, list);
    }
    pageUsers = pageUsers.map((u) => ({
      ...u,
      classes: classMap.get(u.id) ?? [],
    }));
  }

  return {
    summary: {
      totalCount: allUsers.length,
      activeCount: allUsers.length,
      pendingCount,
      lockedCount,
      testCount,
      everActiveCount,
      neverActiveCount,
      onlineCount,
      offlineCount,
      studentOnlineCount,
      filteredCount: filtered.length,
      page: safePage,
      pageSize,
      totalPages,
      onlineWindowSeconds: Math.round(ONLINE_WINDOW_MS / 1000),
      serverTime: new Date(nowMs).toISOString(),
    },
    classes,
    users: pageUsers,
  };
}
