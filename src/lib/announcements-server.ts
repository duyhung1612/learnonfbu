import { cache } from "react";
import { unstable_cache } from "next/cache";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { isEnrollmentExpired } from "@/lib/batch-queries";
import {
  isAnnouncementActiveAt,
  isAnnouncementUnreadForUser,
  matchesAnnouncementAudience,
  normalizeAnnouncementMatchText,
  sanitizeAnnouncementCtaUrl,
  type AdminAnnouncementRow,
  type AnnouncementAudienceContext,
  type UserAnnouncementItem,
} from "@/lib/announcements";
import {
  normalizeOptionalRoleTerminology,
  normalizeRoleTerminologyForDisplay,
} from "@/lib/role-terminology";

interface CachedAnnouncementRaw {
  id: string;
  title: string;
  content: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  priority: AdminAnnouncementRow["priority"];
  targetType: AdminAnnouncementRow["targetType"];
  targetClassId: string | null;
  targetClassLabel: string | null;
  targetSubject: string | null;
  displayMode: AdminAnnouncementRow["displayMode"];
  frequency: AdminAnnouncementRow["frequency"];
  requireAck: boolean;
  isPinned: boolean;
  isActive: boolean;
  showImmediately: boolean;
  startsAt: string | null;
  endsAt: string | null;
  contentVersion: number;
  createdAt: string;
  updatedAt: string;
}

const fetchCachedActiveAnnouncementDefinitions = unstable_cache(
  async (): Promise<CachedAnnouncementRaw[]> => {
    const rows = await prisma.announcement.findMany({
      where: { isActive: true },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: {
        targetClass: { select: { code: true, name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      content: row.content,
      ctaLabel: row.ctaLabel,
      ctaUrl: sanitizeAnnouncementCtaUrl(row.ctaUrl),
      priority: row.priority,
      targetType: row.targetType,
      targetClassId: row.targetClassId,
      targetClassLabel: row.targetClass
        ? `${row.targetClass.code}`
        : null,
      targetSubject: row.targetSubject,
      displayMode: row.displayMode,
      frequency: row.frequency,
      requireAck: row.requireAck,
      isPinned: row.isPinned,
      isActive: row.isActive,
      showImmediately: row.showImmediately,
      startsAt: row.startsAt ? row.startsAt.toISOString() : null,
      endsAt: row.endsAt ? row.endsAt.toISOString() : null,
      contentVersion: row.contentVersion,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  },
  ["active-announcements-defs-v1"],
  {
    revalidate: CACHE_TTL_SECONDS.announcements,
    tags: [CACHE_TAGS.announcements],
  }
);

const getCachedUserAudienceContext = cache(
  async (
    userId: string,
    role: Role
  ): Promise<AnnouncementAudienceContext> => {
    const now = new Date();
    if (role === "ADMIN") {
      return { role: "ADMIN", activeClassIds: [], activeSubjects: [] };
    }

    if (role === "TEACHER") {
      const [managedClasses, createdExams] = await Promise.all([
        prisma.class.findMany({
          where: { teacherId: userId },
          select: { id: true, code: true, name: true, moduleGroup: true },
        }),
        prisma.exam.findMany({
          where: { creatorId: userId, deletedAt: null },
          select: { subject: true },
          distinct: ["subject"],
        }),
      ]);
      const subjectSet = new Set<string>();
      for (const c of managedClasses) {
        if (c.moduleGroup) subjectSet.add(c.moduleGroup);
        if (c.name) subjectSet.add(c.name);
        if (c.code) subjectSet.add(c.code);
      }
      for (const e of createdExams) {
        if (e.subject) subjectSet.add(e.subject);
      }
      return {
        role: "TEACHER",
        activeClassIds: managedClasses.map((c) => c.id),
        activeSubjects: Array.from(subjectSet),
      };
    }

    const enrollments = await prisma.classEnrollment.findMany({
      where: { studentId: userId, approvalStatus: "APPROVED" },
      select: {
        classId: true,
        expiresAt: true,
        batch: { select: { endsAt: true, isActive: true } },
        class: {
          select: {
            code: true,
            name: true,
            moduleGroup: true,
            examAssignments: {
              where: { exam: { deletedAt: null, status: { in: ["PUBLISHED", "CLOSED"] } } },
              select: { exam: { select: { subject: true } } },
            },
          },
        },
      },
    });

    const activeClassIds: string[] = [];
    const subjectSet = new Set<string>();
    for (const enr of enrollments) {
      if (isEnrollmentExpired(enr, now)) continue;
      activeClassIds.push(enr.classId);
      if (enr.class.moduleGroup) subjectSet.add(enr.class.moduleGroup);
      if (enr.class.name) subjectSet.add(enr.class.name);
      if (enr.class.code) subjectSet.add(enr.class.code);
      for (const ea of enr.class.examAssignments) {
        if (ea.exam.subject) subjectSet.add(ea.exam.subject);
      }
    }

    return {
      role: "STUDENT",
      activeClassIds,
      activeSubjects: Array.from(subjectSet),
    };
  }
);

export async function getUserAudienceContext(params: {
  userId: string;
  role: Role;
  now?: Date;
}): Promise<AnnouncementAudienceContext> {
  return getCachedUserAudienceContext(params.userId, params.role);
}

export async function getActiveAnnouncementsForUser(params: {
  userId: string;
  role: Role;
  now?: Date;
}): Promise<{
  items: UserAnnouncementItem[];
  unreadCount: number;
  urgentUnreadIds: string[];
}> {
  try {
    const now = params.now ?? new Date();
    const nowMs = now.getTime();
    const allDefs = await fetchCachedActiveAnnouncementDefinitions();
    const liveDefs = allDefs.filter((def) => isAnnouncementActiveAt(def, nowMs));
    if (liveDefs.length === 0) {
      return { items: [], unreadCount: 0, urgentUnreadIds: [] };
    }

    const needsAudienceLookup = liveDefs.some(
      (def) => def.targetType === "CLASS" || def.targetType === "SUBJECT"
    );
    const [audienceCtx, receipts] = await Promise.all([
      needsAudienceLookup
        ? getUserAudienceContext({
            userId: params.userId,
            role: params.role,
            now,
          })
        : Promise.resolve<AnnouncementAudienceContext>({
            role: params.role,
            activeClassIds: [],
            activeSubjects: [],
          }),
      prisma.announcementReceipt.findMany({
        where: {
          userId: params.userId,
          announcementId: { in: liveDefs.map((d) => d.id) },
        },
        select: {
          announcementId: true,
          readAt: true,
          ackedAt: true,
        },
      }),
    ]);

    const matchingDefs = liveDefs.filter((def) =>
      matchesAnnouncementAudience(def, audienceCtx)
    );
    if (matchingDefs.length === 0) {
      return { items: [], unreadCount: 0, urgentUnreadIds: [] };
    }
    const receiptMap = new Map(receipts.map((r) => [r.announcementId, r]));

    const items: UserAnnouncementItem[] = matchingDefs.map((def) => {
      const r = receiptMap.get(def.id);
      const readAt = r?.readAt ? r.readAt.toISOString() : null;
      const ackedAt = r?.ackedAt ? r.ackedAt.toISOString() : null;
      return {
        id: def.id,
        title: normalizeRoleTerminologyForDisplay(def.title),
        content: normalizeRoleTerminologyForDisplay(def.content),
        ctaLabel: normalizeOptionalRoleTerminology(def.ctaLabel),
        ctaUrl: def.ctaUrl,
        priority: def.priority,
        targetType: def.targetType,
        targetClassId: def.targetClassId,
        targetClassLabel: def.targetClassLabel,
        targetSubject: def.targetSubject,
        displayMode: def.displayMode,
        frequency: def.frequency,
        requireAck: def.requireAck,
        isPinned: def.isPinned,
        showImmediately: def.showImmediately,
        startsAt: def.startsAt,
        endsAt: def.endsAt,
        contentVersion: def.contentVersion,
        createdAt: def.createdAt,
        updatedAt: def.updatedAt,
        readAt,
        ackedAt,
        isUnread: isAnnouncementUnreadForUser({
          requireAck: def.requireAck,
          readAt,
          ackedAt,
        }),
      };
    });

    // Ưu tiên: ghim -> khẩn cấp -> quan trọng -> mới nhất
    const priorityRank = { URGENT: 0, IMPORTANT: 1, NORMAL: 2 } as const;
    items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (priorityRank[a.priority] !== priorityRank[b.priority]) {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });

    const unreadCount = items.filter((i) => i.isUnread).length;
    const urgentUnreadIds = items
      .filter((i) => i.isUnread && (i.showImmediately || i.priority === "URGENT"))
      .map((i) => i.id);

    return { items, unreadCount, urgentUnreadIds };
  } catch (err) {
    console.error("Load active announcements error:", err);
    return { items: [], unreadCount: 0, urgentUnreadIds: [] };
  }
}

export async function getAvailableAnnouncementSubjects(): Promise<string[]> {
  const [classes, examSubjects] = await Promise.all([
    prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { name: true, moduleGroup: true },
    }),
    prisma.exam.findMany({
      where: { deletedAt: null },
      select: { subject: true },
      distinct: ["subject"],
    }),
  ]);
  const map = new Map<string, string>();
  for (const c of classes) {
    for (const v of [c.moduleGroup, c.name]) {
      const clean = (v || "").trim();
      if (!clean) continue;
      const key = normalizeAnnouncementMatchText(clean);
      if (key && !map.has(key)) map.set(key, clean);
    }
  }
  for (const e of examSubjects) {
    const clean = (e.subject || "").trim();
    if (!clean) continue;
    const key = normalizeAnnouncementMatchText(clean);
    if (key && !map.has(key)) map.set(key, clean);
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "vi"));
}

export async function getAdminAnnouncementsWithStats(): Promise<
  AdminAnnouncementRow[]
> {
  const now = new Date();
  const nowMs = now.getTime();

  const [rows, activeUsers, classes] = await Promise.all([
    prisma.announcement.findMany({
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        targetClass: { select: { code: true, name: true } },
        receipts: {
          select: { userId: true, readAt: true, ackedAt: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        role: true,
        enrollments: {
          select: {
            classId: true,
            expiresAt: true,
            batch: { select: { endsAt: true, isActive: true } },
          },
        },
        managedClasses: { select: { id: true } },
      },
    }),
    prisma.class.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        moduleGroup: true,
        examAssignments: {
          where: { exam: { deletedAt: null } },
          select: { exam: { select: { subject: true } } },
        },
      },
    }),
  ]);

  const classSubjectMap = new Map<string, string[]>();
  for (const cls of classes) {
    const list: string[] = [];
    if (cls.moduleGroup) list.push(cls.moduleGroup);
    if (cls.name) list.push(cls.name);
    if (cls.code) list.push(cls.code);
    for (const ea of cls.examAssignments) {
      if (ea.exam.subject) list.push(ea.exam.subject);
    }
    classSubjectMap.set(cls.id, list);
  }

  const userAudienceMap = new Map<string, AnnouncementAudienceContext>();
  const activeUserIdSet = new Set<string>();
  for (const u of activeUsers) {
    activeUserIdSet.add(u.id);
    if (u.role === "ADMIN") {
      userAudienceMap.set(u.id, {
        role: "ADMIN",
        activeClassIds: [],
        activeSubjects: [],
      });
    } else if (u.role === "TEACHER") {
      const cIds = u.managedClasses.map((c) => c.id);
      const subjs = new Set<string>();
      for (const cid of cIds) {
        for (const s of classSubjectMap.get(cid) ?? []) subjs.add(s);
      }
      userAudienceMap.set(u.id, {
        role: "TEACHER",
        activeClassIds: cIds,
        activeSubjects: Array.from(subjs),
      });
    } else {
      const cIds: string[] = [];
      const subjs = new Set<string>();
      for (const enr of u.enrollments) {
        if (isEnrollmentExpired(enr, now)) continue;
        cIds.push(enr.classId);
        for (const s of classSubjectMap.get(enr.classId) ?? []) subjs.add(s);
      }
      userAudienceMap.set(u.id, {
        role: "STUDENT",
        activeClassIds: cIds,
        activeSubjects: Array.from(subjs),
      });
    }
  }

  return rows.map((row) => {
    const targetUserIds = new Set<string>();
    for (const [uid, ctx] of userAudienceMap.entries()) {
      if (matchesAnnouncementAudience(row, ctx)) {
        targetUserIds.add(uid);
      }
    }
    let readCount = 0;
    let ackedCount = 0;
    for (const r of row.receipts) {
      if (!activeUserIdSet.has(r.userId)) continue;
      if (!targetUserIds.has(r.userId)) continue;
      if (r.readAt) readCount += 1;
      if (r.ackedAt) ackedCount += 1;
    }
    const targetCount = targetUserIds.size;
    const unreadCount = Math.max(
      0,
      targetCount - (row.requireAck ? ackedCount : readCount)
    );
    const startMs = row.startsAt ? row.startsAt.getTime() : null;
    const endMs = row.endsAt ? row.endsAt.getTime() : null;

    return {
      id: row.id,
      title: row.title,
      content: row.content,
      ctaLabel: row.ctaLabel,
      ctaUrl: row.ctaUrl,
      priority: row.priority,
      targetType: row.targetType,
      targetClassId: row.targetClassId,
      targetClassLabel: row.targetClass ? row.targetClass.code : null,
      targetSubject: row.targetSubject,
      displayMode: row.displayMode,
      frequency: row.frequency,
      requireAck: row.requireAck,
      isPinned: row.isPinned,
      isActive: row.isActive,
      showImmediately: row.showImmediately,
      startsAt: row.startsAt ? row.startsAt.toISOString() : null,
      endsAt: row.endsAt ? row.endsAt.toISOString() : null,
      contentVersion: row.contentVersion,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      isExpired: endMs !== null && endMs <= nowMs,
      isScheduled: startMs !== null && startMs > nowMs,
      stats: {
        targetCount,
        readCount,
        ackedCount,
        unreadCount,
      },
    };
  });
}
