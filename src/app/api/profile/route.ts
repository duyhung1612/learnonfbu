import { NextResponse } from "next/server";
import { Gender, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  hashPassword,
  isStrongPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  validateRealVietnameseFullName,
  verifyPassword,
} from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import {
  buildStudentProgressSummary,
  getLeaderboardData,
} from "@/lib/gamification";
import { buildAvatarShopState } from "@/lib/avatar-shop-server";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { normalizeOptionalEmail } from "@/lib/email";

const SAFE_AVATAR_DATA_URI =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_INTERNAL_PATH = /^\/images\/[a-zA-Z0-9._\-\/]+$/;

function sanitizeAvatarInput(
  raw: string | null | undefined
): { valid: boolean; value?: string | null } {
  if (raw === undefined) return { valid: true, value: undefined };
  if (raw === null || raw === "") return { valid: true, value: null };
  const trimmed = raw.trim();
  if (trimmed.includes("..")) {
    return { valid: false };
  }
  if (SAFE_AVATAR_DATA_URI.test(trimmed) || SAFE_INTERNAL_PATH.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  return { valid: false };
}

const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự.")
    .max(100)
    .optional(),
  username: z
    .string()
    .trim()
    .min(2, "Mã tài khoản phải có ít nhất 2 ký tự.")
    .max(50)
    .optional(),
  email: z
    .string()
    .trim()
    .email("Địa chỉ email không hợp lệ.")
    .max(120, "Email tối đa 120 ký tự.")
    .optional()
    .or(z.literal(""))
    .nullable(),
  reduceMotion: z.boolean().optional(),
  gender: z.nativeEnum(Gender).optional(),
  avatarUrl: z.string().max(450000).nullable().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().optional(),
});

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const isStudent = guard.user.role === "STUDENT";
  const [profileUser, shopState, progress, leaderboard, awards, recentAttempts] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: guard.user.id },
        select: {
          id: true,
          fullName: true,
          username: true,
          email: true,
          reduceMotion: true,
          role: true,
          gender: true,
          avatarUrl: true,
          currentStreak: true,
          longestStreak: true,
          lastStudyDate: true,
          isPremium: true,
          enrollments: {
            select: { class: { select: { id: true, code: true, name: true } } },
          },
        },
      }),
      buildAvatarShopState(guard.user.id),
      isStudent
        ? buildStudentProgressSummary(guard.user.id)
        : Promise.resolve({
            todayDiligencePoints: 0,
            totalDiligencePoints: 0,
            completedAttemptsCount: 0,
          }),
      isStudent
        ? getLeaderboardData({ period: "month", currentUserId: guard.user.id })
        : Promise.resolve({ mine: null }),
      isStudent
        ? prisma.monthlyAward.findMany({
            where: { userId: guard.user.id },
            orderBy: { monthKey: "desc" },
          })
        : Promise.resolve([]),
      isStudent
        ? prisma.attempt.findMany({
            where: {
              studentId: guard.user.id,
              deletedAt: null,
              status: { not: "IN_PROGRESS" },
            },
            orderBy: { submittedAt: "desc" },
            take: 15,
            include: {
              exam: { select: { id: true, title: true, language: true } },
            },
          })
        : Promise.resolve([]),
    ]);

  return NextResponse.json({
    user: profileUser,
    shop: shopState,
    progress,
    myRank: leaderboard.mine?.rank ?? null,
    awards,
    recentAttempts,
  });
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `profile_patch:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn cập nhật hồ sơ quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || "Thông tin cá nhân không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: guard.user.id },
  });
  if (!dbUser) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  const d = parsed.data;
  const cleanName = d.fullName
    ? normalizeVietnameseFullName(d.fullName)
    : dbUser.fullName;
  if (d.fullName) {
    const fullNameError = validateRealVietnameseFullName(cleanName);
    if (fullNameError) {
      return NextResponse.json({ error: fullNameError }, { status: 400 });
    }
  }
  const nextUsername = d.username
    ? guard.user.role === "STUDENT"
      ? normalizeUsername(d.username)
      : guard.user.username
    : dbUser.username;

  if (nextUsername.length < 2) {
    return NextResponse.json(
      { error: "MSSV sau chuẩn hóa cần ít nhất 2 ký tự." },
      { status: 400 }
    );
  }

  if (nextUsername !== guard.user.username) {
    const conflict = await prisma.user.findUnique({
      where: { username: nextUsername },
      select: { id: true },
    });
    if (conflict && conflict.id !== guard.user.id) {
      return NextResponse.json(
        { error: `MSSV "${nextUsername}" đã thuộc về tài khoản khác.` },
        { status: 409 }
      );
    }
  }

  const nextEmail =
    d.email !== undefined ? normalizeOptionalEmail(d.email) : dbUser.email;
  if (d.email !== undefined && nextEmail && nextEmail !== dbUser.email) {
    const emailConflict = await prisma.user.findFirst({
      where: {
        id: { not: guard.user.id },
        email: { equals: nextEmail, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (emailConflict) {
      return NextResponse.json(
        { error: `Gmail "${nextEmail}" đã được dùng cho một tài khoản khác.` },
        { status: 409 }
      );
    }
  }
  const nextReduceMotion =
    d.reduceMotion !== undefined ? d.reduceMotion : dbUser.reduceMotion;

  let nextPasswordHash = dbUser.passwordHash;
  let nextIsDefaultPw = dbUser.isDefaultPassword;
  let nextMustChangePw = dbUser.mustChangePassword;
  let nextTokenVersion = dbUser.tokenVersion;

  if (d.newPassword && d.newPassword.trim().length > 0) {
    if (!d.currentPassword) {
      return NextResponse.json(
        { error: "Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu mới." },
        { status: 400 }
      );
    }
    const trimmedNew = d.newPassword.trim();
    if (!isStrongPassword(trimmedNew)) {
      return NextResponse.json(
        { error: STRONG_PASSWORD_MESSAGE },
        { status: 400 }
      );
    }

    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const recentFailures = await prisma.accessLog.count({
      where: {
        userId: dbUser.id,
        action: "PROFILE_PASSWORD_FAILED",
        createdAt: { gte: windowStart },
      },
    });
    if (recentFailures >= 10) {
      return NextResponse.json(
        {
          error:
            "Bạn đã nhập sai mật khẩu hiện tại quá nhiều lần. Vui lòng thử lại sau 10 phút.",
        },
        { status: 429 }
      );
    }

    const okOld = await verifyPassword(d.currentPassword, dbUser.passwordHash);
    if (!okOld) {
      await recordAccessLog({
        userId: dbUser.id,
        username: dbUser.username,
        action: "PROFILE_PASSWORD_FAILED",
        detail: "Nhập sai mật khẩu hiện tại khi cập nhật hồ sơ",
        ...extractClientIpInfo(request),
      });
      return NextResponse.json(
        { error: "Mật khẩu hiện tại không đúng." },
        { status: 400 }
      );
    }
    const sameAsCurrent = await verifyPassword(
      trimmedNew,
      dbUser.passwordHash
    );
    if (sameAsCurrent) {
      return NextResponse.json(
        { error: "Mật khẩu mới phải khác mật khẩu hiện tại." },
        { status: 400 }
      );
    }
    nextPasswordHash = await hashPassword(trimmedNew);
    nextIsDefaultPw = false;
    nextMustChangePw = false;
    nextTokenVersion += 1;
  }

  const avatarCheck = sanitizeAvatarInput(d.avatarUrl);
  if (!avatarCheck.valid) {
    return NextResponse.json(
      {
        error:
          "Ảnh đại diện không hợp lệ. Chỉ chấp nhận ảnh PNG, JPEG, WebP hoặc GIF.",
      },
      { status: 400 }
    );
  }
  const safeAvatar =
    avatarCheck.value === undefined ? dbUser.avatarUrl : avatarCheck.value;

  try {
    const updated = await prisma.user.update({
      where: { id: dbUser.id },
      data: {
        fullName: cleanName,
        username: nextUsername,
        email: nextEmail,
        reduceMotion: nextReduceMotion,
        ...(d.gender ? { gender: d.gender } : {}),
        avatarUrl: safeAvatar,
        passwordHash: nextPasswordHash,
        isDefaultPassword: nextIsDefaultPw,
        mustChangePassword: nextMustChangePw,
        tokenVersion: nextTokenVersion,
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        email: true,
        reduceMotion: true,
        role: true,
        gender: true,
        avatarUrl: true,
        tokenVersion: true,
      },
    });

    await setSessionCookie({
      userId: updated.id,
      tokenVersion: updated.tokenVersion,
      role: updated.role,
    });

    await recordAccessLog({
      userId: updated.id,
      username: updated.username,
      action: "UPDATE_PROFILE",
      detail: `Cập nhật hồ sơ cá nhân (${updated.fullName} · ${updated.username}${
        d.reduceMotion !== undefined
          ? ` · Animation=${updated.reduceMotion ? "TẮT" : "BẬT"}`
          : ""
      })`,
      ...extractClientIpInfo(request),
    });

    const { tokenVersion: _tv, ...safeUpdated } = updated;
    void _tv;

    const response = NextResponse.json({
      user: safeUpdated,
      message: "Đã cập nhật hồ sơ cá nhân thành công!",
    });
    // Dọn cookie cũ (nếu trình duyệt từng lưu) để không rò trạng thái tắt animation sang tài khoản khác trên cùng máy
    response.cookies.set("fbu_reduce_motion", "", {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
    return response;
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        { error: `Mã tài khoản "${nextUsername}" đã tồn tại.` },
        { status: 409 }
      );
    }
    throw err;
  }
}
