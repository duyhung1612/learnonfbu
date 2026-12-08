import { NextResponse } from "next/server";
import { MediaKind, MediaLevel } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import { isSafeExternalHttpUrl } from "@/lib/url-safety";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const createMediaSchema = z.object({
  title: z.string().trim().min(2, "Vui lòng nhập tiêu đề.").max(180),
  kind: z.nativeEnum(MediaKind).default("SONG"),
  level: z.nativeEnum(MediaLevel).default("BEGINNER"),
  language: z.string().trim().min(1).default("Tiếng Anh"),
  externalUrl: z
    .string()
    .trim()
    .url("Vui lòng nhập đường dẫn hợp lệ (https://...).")
    .refine(
      (u) => isSafeExternalHttpUrl(u),
      "Chỉ chấp nhận đường dẫn web http(s):// công khai hợp lệ (không trỏ nội bộ)."
    ),
  description: z.string().trim().max(1000).optional(),
  lyricsOrNotes: z.string().trim().max(4000).optional(),
  quizQuestion: z.string().trim().max(400).optional(),
  quizOptions: z.array(z.string().trim().min(1).max(200)).max(6).optional(),
  quizCorrectIndex: z.number().int().min(0).max(5).optional(),
});

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const level = searchParams.get("level") || "";
  const kind = searchParams.get("kind") || "";
  const language = searchParams.get("language") || "";

  const isStaff =
    guard.user.role === "ADMIN" || guard.user.role === "TEACHER";

  const items = await prisma.mediaResource.findMany({
    where: {
      ...(isStaff
        ? {}
        : {
            OR: [
              { approvalStatus: "APPROVED" },
              { createdById: guard.user.id },
            ],
          }),
      ...(level && Object.values(MediaLevel).includes(level as MediaLevel)
        ? { level: level as MediaLevel }
        : {}),
      ...(kind && Object.values(MediaKind).includes(kind as MediaKind)
        ? { kind: kind as MediaKind }
        : {}),
      ...(language ? { language } : {}),
    },
    orderBy: [{ approvalStatus: "asc" }, { createdAt: "desc" }],
    include: {
      creator: { select: { id: true, fullName: true, username: true, role: true } },
      practices: {
        where: { userId: guard.user.id },
        select: { completedSteps: true, ownSentence: true, quizPassed: true },
      },
    },
  });

  const safeItems = items.map((item) => ({
    ...item,
    quizCorrectIndex: isStaff ? item.quizCorrectIndex : null,
  }));

  return NextResponse.json({ items: safeItems });
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `media_share:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu chia sẻ học liệu quá nhanh. Vui lòng đợi ít giây.",
      burst.retryAfterSeconds
    );
  }

  if (guard.user.role === "STUDENT") {
    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const recentShares = await prisma.mediaResource.count({
      where: {
        createdById: guard.user.id,
        createdAt: { gte: windowStart },
      },
    });
    if (recentShares >= 15) {
      return NextResponse.json(
        {
          error:
            "Bạn đã gửi quá nhiều liên kết học tập trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
        },
        { status: 429 }
      );
    }
  }

  const body = await request.json().catch(() => null);
  const parsed = createMediaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thông tin tài liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const isStaff =
    guard.user.role === "ADMIN" || guard.user.role === "TEACHER";

  const created = await prisma.mediaResource.create({
    data: {
      title: d.title,
      kind: d.kind,
      level: d.level,
      language: d.language,
      externalUrl: d.externalUrl,
      description: d.description || null,
      lyricsOrNotes: d.lyricsOrNotes || null,
      quizQuestion: isStaff && d.quizQuestion ? d.quizQuestion : null,
      quizOptions:
        isStaff && d.quizOptions && d.quizOptions.length >= 2
          ? d.quizOptions
          : undefined,
      quizCorrectIndex:
        isStaff && typeof d.quizCorrectIndex === "number"
          ? d.quizCorrectIndex
          : null,
      createdById: guard.user.id,
      approvalStatus: isStaff ? "APPROVED" : "PENDING",
      approvedById: isStaff ? guard.user.id : null,
    },
    include: {
      creator: { select: { id: true, fullName: true, username: true, role: true } },
    },
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: isStaff ? "ADD_MEDIA_RESOURCE" : "SHARE_MEDIA_RESOURCE",
    detail: `${d.title} (${d.externalUrl})`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json(
    {
      item: created,
      message: isStaff
        ? "Đã thêm bài học mới vào Kho nhạc & phim!"
        : "Đã gửi link chia sẻ! Giáo viên sẽ duyệt trước khi hiển thị cho cả lớp.",
    },
    { status: 201 }
  );
}
