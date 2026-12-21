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
import { loadPersonalProfileViewData } from "@/lib/student-profile-summary";
import { validateBuyerEmailField } from "@/lib/class-materials";
import {
  FBU_MAJOR_OPTIONS,
  findUserCreationConflicts,
  normalizeAdminMajorInput,
  validateOptionalZaloPhone,
} from "@/lib/admin-user-create";
import { getProfileCheckState } from "@/lib/app-settings";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { normalizeOptionalEmail } from "@/lib/email-utils";
import {
  checkNicknameCooldown,
  NICKNAME_MAX_LENGTH,
  sanitizeNicknameColor,
  sanitizeNicknameIcon,
  validateStudentNickname,
} from "@/lib/nickname";
import { getCachedStaffIdentifiers } from "@/lib/nickname-server";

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
    .max(120, "Gmail tối đa 120 ký tự.")
    .optional()
    .nullable(),
  phone: z
    .string()
    .trim()
    .max(25, "Số điện thoại tối đa 25 ký tự.")
    .optional()
    .nullable(),
  major: z
    .string()
    .trim()
    .max(100, "Tên ngành học tối đa 100 ký tự.")
    .optional()
    .nullable(),
  reduceMotion: z.boolean().optional(),
  emailNotificationsEnabled: z.boolean().optional(),
  showOnLeaderboard: z.boolean().optional(),
  nickname: z.string().max(40, "Biệt danh quá dài.").optional().nullable(),
  nicknameColor: z.string().max(30).optional().nullable(),
  nicknameSparkle: z.boolean().optional(),
  nicknameIcon: z.string().max(30).optional().nullable(),
  markProfileVerified: z.boolean().optional(),
  gender: z.nativeEnum(Gender).optional(),
  avatarUrl: z.string().max(450000).nullable().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().optional(),
});

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const data = await loadPersonalProfileViewData({
    userId: guard.user.id,
    role: guard.user.role,
  });

  return NextResponse.json(data);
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
      return NextResponse.json(
        { error: fullNameError, field: "fullName" },
        { status: 400 }
      );
    }
  }
  if (d.username !== undefined) {
    const requestedUsername = normalizeUsername(d.username);
    if (guard.user.role === "STUDENT" && requestedUsername !== dbUser.username) {
      return NextResponse.json(
        {
          error:
            "Mã sinh viên (MSV) được khóa cố định, bạn không thể tự thay đổi.",
        },
        { status: 403 }
      );
    }
  }
  const nextUsername = dbUser.username;

  let nextEmail = dbUser.email;
  if (d.email !== undefined) {
    const trimmedEmail = (d.email || "").trim();
    if (!trimmedEmail) {
      nextEmail = null;
    } else {
      const emailErr = validateBuyerEmailField(trimmedEmail);
      const normalized = normalizeOptionalEmail(trimmedEmail);
      if (emailErr || !normalized) {
        return NextResponse.json(
          { error: emailErr || "Gmail chưa đúng định dạng email.", field: "email" },
          { status: 400 }
        );
      }
      nextEmail = normalized;
    }
  }

  let nextPhone = dbUser.phone;
  if (d.phone !== undefined) {
    const phoneCheck = validateOptionalZaloPhone(d.phone);
    if (!phoneCheck.ok) {
      return NextResponse.json(
        {
          error:
            phoneCheck.error ||
            "SĐT Zalo phải gồm đúng 10 chữ số, bắt đầu bằng số 0 (VD: 0356458178).",
          field: "phone",
        },
        { status: 400 }
      );
    }
    nextPhone = phoneCheck.value;
  }

  if ((d.email !== undefined && nextEmail) || (d.phone !== undefined && nextPhone)) {
    const conflicts = await findUserCreationConflicts(prisma, {
      email: d.email !== undefined && nextEmail !== dbUser.email ? nextEmail : null,
      phone: d.phone !== undefined && nextPhone !== dbUser.phone ? nextPhone : null,
      excludeUserId: guard.user.id,
    });
    if (conflicts.length > 0) {
      // Bảo mật: tuyệt đối không tiết lộ thông tin tài khoản khác khi báo trùng
      const firstField = conflicts[0].field;
      return NextResponse.json(
        {
          error:
            firstField === "phone"
              ? "SĐT Zalo này đã được liên kết với một tài khoản khác."
              : "Gmail này đã được liên kết với một tài khoản khác.",
          field: firstField,
        },
        { status: 409 }
      );
    }
  }

  let nextMajor = dbUser.major;
  if (d.major !== undefined) {
    const normalizedMajor = normalizeAdminMajorInput(d.major);
    if (!normalizedMajor) {
      nextMajor = null;
    } else if (
      normalizedMajor === dbUser.major ||
      FBU_MAJOR_OPTIONS.some((opt) => opt === normalizedMajor)
    ) {
      nextMajor = normalizedMajor;
    } else {
      return NextResponse.json(
        {
          error: "Vui lòng chọn ngành học từ danh sách 11 ngành FBU có sẵn.",
          field: "major",
        },
        { status: 400 }
      );
    }
  }

  const shouldMarkProfileVerified =
    d.markProfileVerified === true ||
    d.fullName !== undefined ||
    d.email !== undefined ||
    d.phone !== undefined ||
    d.major !== undefined;
  const profileCheckState = shouldMarkProfileVerified
    ? await getProfileCheckState()
    : null;
  const nextProfileVerifiedVersion =
    profileCheckState &&
    dbUser.profileVerifiedVersion < profileCheckState.version
      ? profileCheckState.version
      : dbUser.profileVerifiedVersion;
  const nextProfileVerifiedAt =
    profileCheckState &&
    (dbUser.profileVerifiedVersion < profileCheckState.version ||
      d.markProfileVerified === true)
      ? new Date()
      : dbUser.profileVerifiedAt;
  const nextReduceMotion =
    d.reduceMotion !== undefined ? d.reduceMotion : dbUser.reduceMotion;
  const nextEmailNotificationsEnabled =
    d.emailNotificationsEnabled !== undefined
      ? d.emailNotificationsEnabled
      : dbUser.emailNotificationsEnabled;
  const nextShowOnLeaderboard =
    d.showOnLeaderboard !== undefined
      ? d.showOnLeaderboard
      : dbUser.showOnLeaderboard;
  const leaderboardVisibilityChanged =
    d.showOnLeaderboard !== undefined &&
    nextShowOnLeaderboard !== dbUser.showOnLeaderboard;

  // Biệt danh sinh viên & hiệu ứng riêng cho Premium
  let nextNickname = dbUser.nickname;
  let nextNicknameUpdatedAt = dbUser.nicknameUpdatedAt;
  let nextNicknameColor = dbUser.nicknameColor;
  let nextNicknameSparkle = dbUser.nicknameSparkle;
  let nextNicknameIcon = dbUser.nicknameIcon;
  let nicknameChanged = false;
  let nicknameStyleChanged = false;
  const effectiveIsPremium = guard.user.isPremium;

  if (d.nickname !== undefined) {
    const rawTrimmed = (d.nickname ?? "").trim();
    if (Array.from(rawTrimmed).length > NICKNAME_MAX_LENGTH) {
      return NextResponse.json(
        {
          error: `Biệt danh tối đa ${NICKNAME_MAX_LENGTH} ký tự.`,
          field: "nickname",
        },
        { status: 400 }
      );
    }
    const staffIdentifiers = rawTrimmed
      ? await getCachedStaffIdentifiers().catch(() => [])
      : [];
    const nickRes = validateStudentNickname(d.nickname, { staffIdentifiers });
    if (!nickRes.ok) {
      return NextResponse.json(
        { error: nickRes.error || "Biệt danh không hợp lệ.", field: "nickname" },
        { status: 400 }
      );
    }
    const candidateNick = nickRes.value;
    const prevNick = dbUser.nickname?.trim() || null;
    if (candidateNick !== prevNick) {
      // Đổi sang biệt danh mới (hoặc đặt mới) thì kiểm tra hạn mức 7 ngày (thường) / 1 ngày (Premium).
      // Xóa trống biệt danh được phép bất kỳ lúc nào nhưng KHÔNG reset bộ đếm hạn mức.
      if (candidateNick !== null && guard.user.role === "STUDENT") {
        const cooldown = checkNicknameCooldown({
          nicknameUpdatedAt: dbUser.nicknameUpdatedAt,
          isPremium: effectiveIsPremium,
        });
        if (!cooldown.canChange) {
          return NextResponse.json(
            {
              error: cooldown.message || "Bạn đã đổi biệt danh gần đây.",
              field: "nickname",
              nextAllowedAt: cooldown.nextAllowedAt?.toISOString() ?? null,
            },
            { status: 429 }
          );
        }
        nextNicknameUpdatedAt = new Date();
      }
      nextNickname = candidateNick;
      nicknameChanged = true;
    }
  }

  const wantsNicknameStyleChange =
    d.nicknameColor !== undefined ||
    d.nicknameSparkle !== undefined ||
    d.nicknameIcon !== undefined;
  if (wantsNicknameStyleChange) {
    if (guard.user.role === "STUDENT" && !effectiveIsPremium) {
      return NextResponse.json(
        {
          error:
            "Màu chữ, hiệu ứng lấp lánh và biểu tượng cạnh biệt danh chỉ dành cho tài khoản Premium.",
          field: "nickname",
        },
        { status: 403 }
      );
    }
    if (d.nicknameColor !== undefined) {
      const nextColor = sanitizeNicknameColor(d.nicknameColor);
      if (nextColor !== (dbUser.nicknameColor || "default")) {
        nicknameStyleChanged = true;
      }
      nextNicknameColor = nextColor === "default" ? null : nextColor;
    }
    if (d.nicknameSparkle !== undefined) {
      if (d.nicknameSparkle !== dbUser.nicknameSparkle) {
        nicknameStyleChanged = true;
      }
      nextNicknameSparkle = Boolean(d.nicknameSparkle);
    }
    if (d.nicknameIcon !== undefined) {
      const nextIcon = sanitizeNicknameIcon(d.nicknameIcon);
      if (nextIcon !== (dbUser.nicknameIcon || "")) {
        nicknameStyleChanged = true;
      }
      nextNicknameIcon = nextIcon || null;
    }
  }

  let nextPasswordHash = dbUser.passwordHash;
  let nextIsDefaultPw = dbUser.isDefaultPassword;
  let nextMustChangePw = dbUser.mustChangePassword;
  let nextTokenVersion = dbUser.tokenVersion;

  if (d.newPassword && d.newPassword.trim().length > 0) {
    if (!d.currentPassword) {
      return NextResponse.json(
        {
          error: "Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu mới.",
          field: "currentPassword",
        },
        { status: 400 }
      );
    }
    const trimmedNew = d.newPassword.trim();
    if (!isStrongPassword(trimmedNew)) {
      return NextResponse.json(
        { error: STRONG_PASSWORD_MESSAGE, field: "newPassword" },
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
          field: "currentPassword",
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
        { error: "Mật khẩu hiện tại không đúng.", field: "currentPassword" },
        { status: 400 }
      );
    }
    const sameAsCurrent = await verifyPassword(
      trimmedNew,
      dbUser.passwordHash
    );
    if (sameAsCurrent) {
      return NextResponse.json(
        {
          error: "Mật khẩu mới phải khác mật khẩu hiện tại.",
          field: "newPassword",
        },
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
        phone: nextPhone,
        major: nextMajor,
        profileVerifiedVersion: nextProfileVerifiedVersion,
        profileVerifiedAt: nextProfileVerifiedAt,
        reduceMotion: nextReduceMotion,
        emailNotificationsEnabled: nextEmailNotificationsEnabled,
        showOnLeaderboard: nextShowOnLeaderboard,
        nickname: nextNickname,
        nicknameUpdatedAt: nextNicknameUpdatedAt,
        nicknameColor: nextNicknameColor,
        nicknameSparkle: nextNicknameSparkle,
        nicknameIcon: nextNicknameIcon,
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
        phone: true,
        major: true,
        profileVerifiedVersion: true,
        profileVerifiedAt: true,
        reduceMotion: true,
        emailNotificationsEnabled: true,
        showOnLeaderboard: true,
        nickname: true,
        nicknameUpdatedAt: true,
        nicknameColor: true,
        nicknameSparkle: true,
        nicknameIcon: true,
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

    if (
      leaderboardVisibilityChanged ||
      nicknameChanged ||
      nicknameStyleChanged ||
      (d.fullName !== undefined && cleanName !== dbUser.fullName)
    ) {
      revalidateCacheTagsNow(CACHE_TAGS.leaderboard, CACHE_TAGS.homePublic);
    }

    await recordAccessLog({
      userId: updated.id,
      username: updated.username,
      action: "UPDATE_PROFILE",
      detail: `Cập nhật hồ sơ cá nhân (${updated.fullName} · ${updated.username}${
        d.reduceMotion !== undefined
          ? ` · Animation=${updated.reduceMotion ? "TẮT" : "BẬT"}`
          : ""
      }${
        leaderboardVisibilityChanged
          ? ` · Bảng Phong Thần=${updated.showOnLeaderboard ? "HIỆN" : "ẨN"}`
          : ""
      })`,
      ...extractClientIpInfo(request),
    });

    const { tokenVersion: _tv, ...safeUpdated } = updated;
    void _tv;

    const response = NextResponse.json({
      user: {
        ...safeUpdated,
        profileVerifiedAt: safeUpdated.profileVerifiedAt
          ? safeUpdated.profileVerifiedAt.toISOString()
          : null,
        nicknameUpdatedAt: safeUpdated.nicknameUpdatedAt
          ? safeUpdated.nicknameUpdatedAt.toISOString()
          : null,
      },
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
