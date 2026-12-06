import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  verifyPassword,
} from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import { buildStudentProgressSummary, getLeaderboardData } from "@/lib/gamification";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Họ tên phải có ít nhất 2 ký tự.").max(100),
  username: z.string().trim().min(2, "MSSV phải có ít nhất 2 ký tự.").max(50),
  avatarUrl: z.string().max(450000).nullable().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().optional(),
});

export async function GET() {
  const guard = await guardApi(["STUDENT", "TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const [profileUser, progress, leaderboard, awards, recentAttempts] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: guard.user.id },
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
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
      buildStudentProgressSummary(guard.user.id),
      getLeaderboardData({ period: "month", currentUserId: guard.user.id }),
      prisma.monthlyAward.findMany({
        where: { userId: guard.user.id },
        orderBy: { monthKey: "desc" },
      }),
      prisma.attempt.findMany({
        where: { studentId: guard.user.id, status: { not: "IN_PROGRESS" } },
        orderBy: { submittedAt: "desc" },
        take: 15,
        include: {
          exam: { select: { id: true, title: true, language: true } },
        },
      }),
    ]);

  return NextResponse.json({
    user: profileUser,
    progress,
    myRank: leaderboard.mine?.rank ?? null,
    awards,
    recentAttempts,
  });
}

export async function PATCH(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thông tin cá nhân không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const cleanName = normalizeVietnameseFullName(d.fullName);
  const nextUsername = normalizeUsername(d.username);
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

  const dbUser = await prisma.user.findUnique({
    where: { id: guard.user.id },
  });
  if (!dbUser) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  }

  let nextPasswordHash = dbUser.passwordHash;
  let nextIsDefaultPw = dbUser.isDefaultPassword;
  let nextTokenVersion = dbUser.tokenVersion;

  if (d.newPassword && d.newPassword.trim().length > 0) {
    if (!d.currentPassword) {
      return NextResponse.json(
        { error: "Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu mới." },
        { status: 400 }
      );
    }
    if (d.newPassword.trim().length < 6) {
      return NextResponse.json(
        { error: "Mật khẩu mới cần ít nhất 6 ký tự." },
        { status: 400 }
      );
    }
    const okOld = await verifyPassword(d.currentPassword, dbUser.passwordHash);
    if (!okOld) {
      return NextResponse.json(
        { error: "Mật khẩu hiện tại không đúng." },
        { status: 400 }
      );
    }
    nextPasswordHash = await hashPassword(d.newPassword.trim());
    nextIsDefaultPw = false;
    nextTokenVersion += 1;
  }

  const safeAvatar =
    d.avatarUrl === null || d.avatarUrl === ""
      ? null
      : d.avatarUrl &&
        (d.avatarUrl.startsWith("data:image/") ||
          d.avatarUrl.startsWith("/") ||
          d.avatarUrl.startsWith("https://"))
      ? d.avatarUrl
      : dbUser.avatarUrl;

  const updated = await prisma.user.update({
    where: { id: dbUser.id },
    data: {
      fullName: cleanName,
      username: nextUsername,
      avatarUrl: safeAvatar,
      passwordHash: nextPasswordHash,
      isDefaultPassword: nextIsDefaultPw,
      tokenVersion: nextTokenVersion,
    },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      avatarUrl: true,
      tokenVersion: true,
    },
  });

  await setSessionCookie({
    userId: updated.id,
    tokenVersion: updated.tokenVersion,
  });

  await recordAccessLog({
    userId: updated.id,
    username: updated.username,
    action: "UPDATE_STUDENT_PROFILE",
    detail: `Sinh viên cập nhật hồ sơ cá nhân (${updated.fullName} · ${updated.username})`,
    ipAddress: extractClientIp(request),
  });

  return NextResponse.json({
    user: updated,
    message: "Đã cập nhật hồ sơ cá nhân thành công!",
  });
}
