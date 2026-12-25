import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import { canStudentAccessLearningResource } from "@/lib/learning-resources/access";

const syncSchema = z.object({
  action: z.literal("sync").optional(),
  sessionId: z.string().trim().min(1).max(120),
  deltaActiveSeconds: z.number().int().min(0).max(3600),
  currentItemIndex: z.number().int().min(0).max(500).optional(),
  currentItemLabel: z.string().trim().max(120).optional().nullable(),
  ended: z.boolean().optional(),
});

async function handleSyncSession(params: {
  resourceId: string;
  studentId: string;
  maxViewDurationMinutes: number | null;
  renderedItemCount: number;
  rawBody: unknown;
}) {
  const parsed = syncSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu ghi nhận lượt xem không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const now = new Date();
  const view = await prisma.learningResourceView.findUnique({
    where: {
      resourceId_studentId: {
        resourceId: params.resourceId,
        studentId: params.studentId,
      },
    },
  });

  if (!view || !view.currentSessionId || view.currentSessionId !== d.sessionId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const wallElapsedSinceLastSync = Math.max(
    0,
    Math.round((now.getTime() - view.updatedAt.getTime()) / 1000)
  );
  const clampedDelta = Math.min(
    d.deltaActiveSeconds,
    Math.max(1, wallElapsedSinceLastSync + 15),
    300
  );

  const maxSessionSeconds =
    params.maxViewDurationMinutes && params.maxViewDurationMinutes > 0
      ? params.maxViewDurationMinutes * 60
      : null;

  const remainingAllowed =
    maxSessionSeconds !== null
      ? Math.max(0, maxSessionSeconds - view.currentSessionSeconds)
      : clampedDelta;
  const effectiveDelta = Math.min(clampedDelta, remainingAllowed);
  const nextSessionSeconds = view.currentSessionSeconds + effectiveDelta;
  const nextTotalSeconds = view.totalDurationSeconds + effectiveDelta;

  const maxIdx = Math.max(0, params.renderedItemCount - 1);
  const safeItemIdx =
    d.currentItemIndex !== undefined
      ? Math.min(maxIdx, Math.max(0, d.currentItemIndex))
      : view.lastItemIndex;
  const safeMaxReached = Math.max(view.maxItemReached, safeItemIdx);
  const durationExceeded =
    maxSessionSeconds !== null && nextSessionSeconds >= maxSessionSeconds;

  await prisma.learningResourceView.update({
    where: { id: view.id },
    data: {
      currentSessionSeconds: nextSessionSeconds,
      totalDurationSeconds: nextTotalSeconds,
      lastItemIndex: safeItemIdx,
      lastItemLabel: d.currentItemLabel?.trim() || view.lastItemLabel,
      maxItemReached: safeMaxReached,
      lastViewedAt: now,
      ...(d.ended || durationExceeded ? { currentSessionId: null } : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    sessionSeconds: nextSessionSeconds,
    totalDurationSeconds: nextTotalSeconds,
    durationExceeded,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const rawBody = await request.json().catch(() => null);

  const access = await canStudentAccessLearningResource({
    studentId: guard.user.id,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    return NextResponse.json(
      {
        error: access.reason || "Bạn không có quyền xem tài liệu này.",
        blockedReason: access.resource && !access.resource.isOpen ? "CLOSED" : "FORBIDDEN",
      },
      { status: access.statusCode || 403 }
    );
  }

  // Cho phép sendBeacon (POST) dùng cùng endpoint để lưu khi đóng tab
  if (rawBody && typeof rawBody === "object" && (rawBody as { action?: string }).action === "sync") {
    return handleSyncSession({
      resourceId: id,
      studentId: guard.user.id,
      maxViewDurationMinutes: access.resource.maxViewDurationMinutes,
      renderedItemCount: access.resource.renderedItemCount,
      rawBody,
    });
  }

  const now = new Date();
  const sessionId = crypto.randomUUID();
  const maxViews = access.resource.maxViews;

  const outcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.learningResourceView.findUnique({
      where: {
        resourceId_studentId: {
          resourceId: id,
          studentId: guard.user.id,
        },
      },
    });

    if (existing && maxViews !== null && existing.viewCount >= maxViews) {
      return {
        blocked: true as const,
        viewCount: existing.viewCount,
        totalDurationSeconds: existing.totalDurationSeconds,
      };
    }

    const updated = existing
      ? await tx.learningResourceView.update({
          where: { id: existing.id },
          data: {
            viewCount: { increment: 1 },
            currentSessionId: sessionId,
            currentSessionStartedAt: now,
            currentSessionSeconds: 0,
            lastViewedAt: now,
          },
          select: {
            viewCount: true,
            totalDurationSeconds: true,
            lastItemIndex: true,
            lastItemLabel: true,
            maxItemReached: true,
          },
        })
      : await tx.learningResourceView.create({
          data: {
            resourceId: id,
            studentId: guard.user.id,
            viewCount: 1,
            currentSessionId: sessionId,
            currentSessionStartedAt: now,
            currentSessionSeconds: 0,
            lastItemIndex: 0,
            maxItemReached: 0,
            lastViewedAt: now,
          },
          select: {
            viewCount: true,
            totalDurationSeconds: true,
            lastItemIndex: true,
            lastItemLabel: true,
            maxItemReached: true,
          },
        });

    return { blocked: false as const, view: updated };
  });

  if (outcome.blocked) {
    return NextResponse.json(
      {
        error: `Bạn đã xem hết ${maxViews} lần cho phép đối với tài liệu này.`,
        blockedReason: "MAX_VIEWS_EXCEEDED",
        viewCount: outcome.viewCount,
        maxViews,
        totalDurationSeconds: outcome.totalDurationSeconds,
      },
      { status: 403 }
    );
  }

  // Chỉ tải renderedContent khi đã vượt qua toàn bộ kiểm tra quyền & giới hạn lượt xem
  const contentRow = await prisma.learningResource.findUnique({
    where: { id },
    select: { renderedContent: true },
  });

  return NextResponse.json(
    {
      sessionId,
      viewCount: outcome.view.viewCount,
      maxViews,
      maxViewDurationMinutes: access.resource.maxViewDurationMinutes,
      totalDurationSeconds: outcome.view.totalDurationSeconds,
      lastItemIndex: outcome.view.lastItemIndex,
      lastItemLabel: outcome.view.lastItemLabel,
      renderedItemCount: access.resource.renderedItemCount,
      renderedContent: contentRow?.renderedContent ?? null,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiLite(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const rawBody = await request.json().catch(() => null);
  const resource = await prisma.learningResource.findUnique({
    where: { id },
    select: {
      maxViewDurationMinutes: true,
      renderedItemCount: true,
      deletedAt: true,
    },
  });
  if (!resource || resource.deletedAt) {
    return NextResponse.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
  }

  return handleSyncSession({
    resourceId: id,
    studentId: guard.user.id,
    maxViewDurationMinutes: resource.maxViewDurationMinutes,
    renderedItemCount: resource.renderedItemCount,
    rawBody,
  });
}
