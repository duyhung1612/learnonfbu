import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow, type CacheTagName } from "@/lib/cache-revalidate";
import { Role, UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  generateRandomTempPassword,
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
  validateRealVietnameseFullName,
} from "@/lib/auth/password";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import {
  checkCredentialEmailRateLimit,
  isValidEmailFormat,
  normalizeOptionalEmail,
  resolveUserSavedGmail,
  sendAccountApprovedEmail,
  sendPasswordResetTempEmail,
} from "@/lib/email";
import { maskContact } from "@/lib/mask-pii";
import { PREMIUM_WELCOME_BONUS_COINS } from "@/lib/avatar-shop";
import {
  canonicalizeVietnamPhone,
  findUserCreationConflicts,
  normalizeAdminMajorInput,
  validateOptionalVietnamPhone,
} from "@/lib/admin-user-create";
import {
  ADMIN_USERS_ROW_SELECT,
  serializeAdminUserRow,
} from "@/lib/admin-users-query";

const USERNAME_CHAR_RE = /^[A-Za-z0-9._-]{2,30}$/;

const patchUserSchema = z.object({
  status: z.nativeEnum(UserStatus).optional(),
  resetToDefaultPassword: z.boolean().optional(),
  customPassword: z
    .string()
    .min(8, STRONG_PASSWORD_MESSAGE)
    .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE)
    .optional(),
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự.")
    .max(100, "Họ tên tối đa 100 ký tự.")
    .optional(),
  username: z
    .string()
    .trim()
    .min(2, "MSSV / Tên đăng nhập phải có ít nhất 2 ký tự.")
    .max(30, "MSSV / Tên đăng nhập tối đa 30 ký tự.")
    .optional(),
  email: z.string().trim().max(120, "Gmail tối đa 120 ký tự.").nullable().optional(),
  phone: z.string().trim().max(25, "Số điện thoại quá dài.").nullable().optional(),
  major: z.string().trim().max(100, "Ngành học tối đa 100 ký tự.").nullable().optional(),
  role: z.nativeEnum(Role).optional(),
  isPremium: z.boolean().optional(),
  isTestAccount: z.boolean().optional(),
  classIds: z.array(z.string()).optional(),
  giftCoinsAmount: z
    .number()
    .int("Số Xu tặng phải là số nguyên.")
    .min(1, "Số Xu tặng phải từ 1 trở lên.")
    .max(100000, "Mỗi lần tặng tối đa 100.000 Xu.")
    .optional(),
  giftCoinsNote: z
    .string()
    .trim()
    .max(200, "Lý do tặng Xu tối đa 200 ký tự.")
    .optional(),
  resetRequestId: z.string().trim().min(1).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật tài khoản không hợp lệ." },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  if (target.id === guard.user.id && parsed.data.status === "LOCKED") {
    return NextResponse.json(
      { error: "Không thể tự khóa chính tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  if (
    target.id === guard.user.id &&
    parsed.data.role &&
    parsed.data.role !== target.role
  ) {
    return NextResponse.json(
      { error: "Không thể tự thay đổi vai trò của chính tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  let newPlainPassword: string | undefined;
  let passwordHashUpdate: string | undefined;
  let isDefaultPasswordUpdate: boolean | undefined;
  let mustChangePasswordUpdate: boolean | undefined;
  let bumpTokenVersion = false;

  const normalizedFullName = parsed.data.fullName
    ? normalizeVietnameseFullName(parsed.data.fullName)
    : undefined;
  if (normalizedFullName !== undefined) {
    const fullNameError = validateRealVietnameseFullName(normalizedFullName);
    if (fullNameError) {
      return NextResponse.json({ error: fullNameError }, { status: 400 });
    }
  }

  let normalizedUsername: string | undefined;
  if (parsed.data.username !== undefined) {
    const rawUsernameNoSpaces = parsed.data.username.trim().replace(/\s+/g, "");
    if (!USERNAME_CHAR_RE.test(rawUsernameNoSpaces)) {
      return NextResponse.json(
        {
          error:
            "MSSV / Tên đăng nhập chỉ gồm 2–30 ký tự chữ không dấu, chữ số, dấu chấm (.), gạch dưới (_) hoặc gạch ngang (-).",
        },
        { status: 400 }
      );
    }
    normalizedUsername = normalizeUsername(rawUsernameNoSpaces);
  }

  let cleanEmail: string | null | undefined = undefined;
  if (parsed.data.email !== undefined) {
    const rawEmail = (parsed.data.email || "").trim();
    if (rawEmail && !isValidEmailFormat(rawEmail)) {
      return NextResponse.json(
        { error: "Địa chỉ Gmail / Email không đúng định dạng (ví dụ: sinhvien@gmail.com)." },
        { status: 400 }
      );
    }
    cleanEmail = rawEmail ? normalizeOptionalEmail(rawEmail) : null;
  }

  let cleanPhone: string | null | undefined = undefined;
  if (parsed.data.phone !== undefined) {
    const phoneRes = validateOptionalVietnamPhone(parsed.data.phone);
    if (!phoneRes.ok) {
      return NextResponse.json({ error: phoneRes.error }, { status: 400 });
    }
    cleanPhone = phoneRes.value;
  }

  const cleanMajor =
    parsed.data.major !== undefined
      ? normalizeAdminMajorInput(parsed.data.major)
      : undefined;

  const usernameChanged =
    normalizedUsername !== undefined &&
    normalizedUsername.toLowerCase() !== target.username.toLowerCase();
  const emailChanged =
    cleanEmail !== undefined &&
    (cleanEmail || "").toLowerCase() !== (target.email || "").trim().toLowerCase();
  const phoneChanged =
    cleanPhone !== undefined &&
    (cleanPhone || "") !== (canonicalizeVietnamPhone(target.phone) || "");
  const fullNameChanged =
    normalizedFullName !== undefined && normalizedFullName !== target.fullName;
  const majorChanged =
    cleanMajor !== undefined && (cleanMajor || null) !== (target.major || null);

  if (usernameChanged || emailChanged || phoneChanged) {
    const conflicts = await findUserCreationConflicts(prisma, {
      excludeUserId: id,
      ...(usernameChanged ? { username: normalizedUsername } : {}),
      ...(emailChanged ? { email: cleanEmail } : {}),
      ...(phoneChanged ? { phone: cleanPhone } : {}),
    });
    if (conflicts.length > 0) {
      return NextResponse.json(
        {
          error: conflicts.map((c) => c.message).join(" "),
          conflicts,
        },
        { status: 409 }
      );
    }
  }

  if (parsed.data.resetToDefaultPassword) {
    newPlainPassword = generateRandomTempPassword(10);
    passwordHashUpdate = await hashPassword(newPlainPassword);
    isDefaultPasswordUpdate = true;
    mustChangePasswordUpdate = true;
    bumpTokenVersion = true;
  } else if (parsed.data.customPassword) {
    newPlainPassword = parsed.data.customPassword.trim();
    passwordHashUpdate = await hashPassword(newPlainPassword);
    isDefaultPasswordUpdate = false;
    mustChangePasswordUpdate = false;
    bumpTokenVersion = true;
  }

  if (
    parsed.data.status === "LOCKED" ||
    parsed.data.status === "PENDING" ||
    (parsed.data.role && parsed.data.role !== target.role)
  ) {
    bumpTokenVersion = true;
  }

  const isPendingApprove =
    target.status === "PENDING" && parsed.data.status === "ACTIVE";
  const nowApprove = new Date();
  let autoTempPasswordForApproved: string | null = null;
  if (
    isPendingApprove &&
    !passwordHashUpdate &&
    target.isDefaultPassword &&
    target.mustChangePassword
  ) {
    autoTempPasswordForApproved = generateRandomTempPassword(10);
    passwordHashUpdate = await hashPassword(autoTempPasswordForApproved);
    isDefaultPasswordUpdate = true;
    mustChangePasswordUpdate = true;
  }

  const approvedAtUpdate =
    parsed.data.status === "PENDING"
      ? { approvedAt: null, approvedById: null }
      : parsed.data.status === "ACTIVE" &&
        (target.status === "PENDING" || !target.approvedAt)
      ? {
          approvedAt: nowApprove,
          approvedById: guard.user.id,
          rejectedAt: null,
          rejectedById: null,
          rejectionReason: null,
        }
      : parsed.data.status === "REJECTED"
      ? {
          rejectedAt: nowApprove,
          rejectedById: guard.user.id,
          tokenVersion: { increment: 1 },
        }
      : {};

  try {
    const { user: updated, premiumBonusGranted } = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(normalizedFullName !== undefined ? { fullName: normalizedFullName } : {}),
          ...(normalizedUsername !== undefined ? { username: normalizedUsername } : {}),
          ...(cleanEmail !== undefined ? { email: cleanEmail } : {}),
          ...(cleanPhone !== undefined ? { phone: cleanPhone } : {}),
          ...(cleanMajor !== undefined ? { major: cleanMajor } : {}),
          ...(parsed.data.role ? { role: parsed.data.role } : {}),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...approvedAtUpdate,
          ...(parsed.data.isPremium !== undefined
            ? { isPremium: parsed.data.isPremium }
            : {}),
          ...(parsed.data.isTestAccount !== undefined
            ? { isTestAccount: parsed.data.isTestAccount }
            : {}),
          ...(parsed.data.giftCoinsAmount
            ? { adminBonusCoins: { increment: parsed.data.giftCoinsAmount } }
            : {}),
          ...(passwordHashUpdate ? { passwordHash: passwordHashUpdate } : {}),
          ...(isDefaultPasswordUpdate !== undefined
            ? { isDefaultPassword: isDefaultPasswordUpdate }
            : {}),
          ...(mustChangePasswordUpdate !== undefined
            ? { mustChangePassword: mustChangePasswordUpdate }
            : {}),
          ...(bumpTokenVersion ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: { id: true },
      });

      // Tặng 1.000 Xu Chăm đúng 1 lần duy nhất khi tài khoản được nâng cấp lên Premium
      let grantedBonus = false;
      if (parsed.data.isPremium === true) {
        const bonusRes = await tx.user.updateMany({
          where: {
            id,
            premiumBonusGrantedAt: null,
            premiumBonusCoins: 0,
          },
          data: {
            premiumBonusCoins: PREMIUM_WELCOME_BONUS_COINS,
            premiumBonusGrantedAt: new Date(),
          },
        });
        grantedBonus = bonusRes.count === 1;
      }

      // Lưu thông báo bền vững khi Admin tặng Xu Chăm để người nhận thấy ngay hoặc khi đăng nhập lại
      if (parsed.data.giftCoinsAmount && parsed.data.giftCoinsAmount > 0) {
        const formattedAmount = parsed.data.giftCoinsAmount.toLocaleString("vi-VN");
        await tx.userNotification.create({
          data: {
            userId: id,
            type: "ADMIN_COIN_GIFT",
            title: `Bạn được tặng +${formattedAmount} Xu Chăm!`,
            message: `Quản trị viên vừa tặng bạn ${formattedAmount} Xu Chăm để đổi phụ kiện trong Cửa hàng nhân vật.`,
            amountCoins: parsed.data.giftCoinsAmount,
            note: parsed.data.giftCoinsNote || null,
            createdById: guard.user.id,
          },
        });
      }

      if (parsed.data.isTestAccount === true) {
        await tx.classEnrollment.updateMany({
          where: { studentId: id, studentOrder: { not: null } },
          data: { studentOrder: null },
        });
      }

      if (parsed.data.classIds) {
        const existingEnrs = await tx.classEnrollment.findMany({
          where: { studentId: id },
          select: { classId: true, studentOrder: true },
        });
        const oldOrderByClass = new Map(
          existingEnrs.map((e) => [e.classId, e.studentOrder])
        );
        const existingSet = new Set(existingEnrs.map((e) => e.classId));
        const nextSet = new Set(parsed.data.classIds);

        const toRemove = existingEnrs
          .map((e) => e.classId)
          .filter((cid) => !nextSet.has(cid));
        const removedFallbackOrder =
          existingEnrs.find(
            (e) => !nextSet.has(e.classId) && e.studentOrder !== null
          )?.studentOrder ?? null;
        if (toRemove.length > 0) {
          await tx.classEnrollment.deleteMany({
            where: { studentId: id, classId: { in: toRemove } },
          });
        }

        const toAdd = parsed.data.classIds.filter((cid) => !existingSet.has(cid));
        for (const classId of toAdd) {
          await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;
          const cls = await tx.class.findUnique({
            where: { id: classId },
            select: {
              id: true,
              code: true,
              maxCapacity: true,
              enrollments: {
                where: { student: { isTestAccount: false } },
                select: { studentOrder: true },
              },
            },
          });
          if (!cls) throw new Error("CLASS_NOT_FOUND");
          const effectiveTest = parsed.data.isTestAccount ?? target.isTestAccount;
          if (!effectiveTest && cls.enrollments.length >= cls.maxCapacity) {
            throw new Error(`CLASS_FULL:${cls.code}:${cls.maxCapacity}`);
          }
          const usedOrders = new Set(
            cls.enrollments
              .map((e) => e.studentOrder)
              .filter((o): o is number => o !== null)
          );
          const preferred =
            effectiveTest
              ? null
              : oldOrderByClass.get(classId) ?? removedFallbackOrder ?? null;
          let nextOrder: number | null = null;
          if (preferred && preferred >= 1 && preferred <= cls.maxCapacity && !usedOrders.has(preferred)) {
            nextOrder = preferred;
          }
          await tx.classEnrollment.create({
            data: {
              classId,
              studentId: id,
              studentOrder: nextOrder,
              approvalStatus: "APPROVED",
              requestSource: "ADMIN_CREATED",
              requestedAt: nowApprove,
              approvedAt: nowApprove,
              approvedById: guard.user.id,
            },
          });
        }
      }

      if (isPendingApprove) {
        await tx.classEnrollment.updateMany({
          where: { studentId: id, approvalStatus: "PENDING" },
          data: {
            approvalStatus: "APPROVED",
            approvedAt: nowApprove,
            approvedById: guard.user.id,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
          },
        });
      }

      const fullRow = await tx.user.findUniqueOrThrow({
        where: { id },
        select: ADMIN_USERS_ROW_SELECT,
      });

      return {
        user: serializeAdminUserRow(fullRow, Date.now()),
        premiumBonusGranted: grantedBonus,
      };
    });

    let resetEmailSent = false;
    let resetEmailTargetMasked: string | null = null;
    let resetEmailStatus: string | undefined;

    if (parsed.data.resetToDefaultPassword && newPlainPassword) {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      if (parsed.data.resetRequestId) {
        await prisma.accessLog
          .updateMany({
            where: {
              id: parsed.data.resetRequestId,
              action: "PASSWORD_RESET_REQUEST",
            },
            data: { action: "PASSWORD_RESET_REQUEST_DONE" },
          })
          .catch(() => null);
      }
      await prisma.accessLog
        .updateMany({
          where: {
            action: "PASSWORD_RESET_REQUEST",
            createdAt: { gte: sevenDaysAgo },
            OR: [
              { userId: updated.id },
              { username: updated.username },
            ],
          },
          data: { action: "PASSWORD_RESET_REQUEST_DONE" },
        })
        .catch(() => null);

      const savedGmail = await resolveUserSavedGmail(updated.id, updated.email);
      if (savedGmail) {
        resetEmailTargetMasked = maskContact(savedGmail);
        const credRate = await checkCredentialEmailRateLimit({
          username: updated.username,
          email: savedGmail,
          flow: "ADMIN_RESET",
        });
        if (!credRate.allowed) {
          resetEmailSent = false;
          resetEmailStatus = "RATE_LIMITED";
        } else {
          const mailRes = await sendPasswordResetTempEmail({
            userId: updated.id,
            email: savedGmail,
            fullName: updated.fullName,
            username: updated.username,
            tempPassword: newPlainPassword,
            source: "ADMIN_RESET",
          }).catch(() => ({
            delivered: false,
            status: "FAILED",
            isQuotaExceeded: false,
          }));
          resetEmailSent = mailRes.delivered;
          resetEmailStatus = mailRes.status;
        }
      } else {
        resetEmailStatus = "NO_EMAIL";
      }
    }

    const isCoinGiftOnly =
      Boolean(parsed.data.giftCoinsAmount) &&
      !parsed.data.status &&
      !parsed.data.role &&
      !parsed.data.resetToDefaultPassword &&
      !parsed.data.customPassword &&
      parsed.data.isPremium === undefined &&
      parsed.data.isTestAccount === undefined &&
      !parsed.data.classIds &&
      !fullNameChanged &&
      !usernameChanged &&
      !emailChanged &&
      !phoneChanged &&
      !majorChanged;

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action:
        target.status === "PENDING" && updated.status === "ACTIVE"
          ? "ADMIN_APPROVE_USER"
          : isCoinGiftOnly
          ? "ADMIN_GIFT_COINS"
          : "ADMIN_UPDATE_USER",
      detail: `Cập nhật ${updated.username}: ${
        fullNameChanged ? `họ tên="${updated.fullName}" ` : ""
      }${
        usernameChanged ? `tên ĐN=${target.username}->${updated.username} ` : ""
      }${
        emailChanged ? `gmail=${updated.email || "trống"} ` : ""
      }${
        phoneChanged ? `sđt=${updated.phone || "trống"} ` : ""
      }${
        majorChanged ? `ngành=${updated.major || "trống"} ` : ""
      }${
        parsed.data.role && parsed.data.role !== target.role
          ? `role=${parsed.data.role} `
          : ""
      }${
        parsed.data.status ? `status=${parsed.data.status} ` : ""
      }${
        parsed.data.classIds ? `lớp(${parsed.data.classIds.length}) ` : ""
      }${
        parsed.data.isPremium !== undefined
          ? `isPremium=${parsed.data.isPremium}${
              premiumBonusGranted
                ? ` (+${PREMIUM_WELCOME_BONUS_COINS} Xu Premium)`
                : ""
            } `
          : ""
      }${
        parsed.data.giftCoinsAmount
          ? `tặng +${parsed.data.giftCoinsAmount} Xu${
              parsed.data.giftCoinsNote
                ? ` (${parsed.data.giftCoinsNote})`
                : ""
            } `
          : ""
      }${
        parsed.data.isTestAccount !== undefined
          ? `isTestAccount=${parsed.data.isTestAccount} `
          : ""
      }${
        parsed.data.resetToDefaultPassword && newPlainPassword
          ? resetEmailSent
            ? "cấp lại mật khẩu tạm (đã gửi tự động qua Gmail đã lưu)"
            : resetEmailTargetMasked
            ? `cấp lại mật khẩu tạm (gửi Gmail thất bại: ${resetEmailStatus || "ERROR"})`
            : "cấp lại mật khẩu tạm (tài khoản chưa lưu Gmail)"
          : newPlainPassword
          ? "đặt mật khẩu tùy chỉnh"
          : ""
      }`.trim(),
      ...extractClientIpInfo(request),
    });

    const tagsToBust: CacheTagName[] = [];
    if (
      parsed.data.classIds ||
      parsed.data.status ||
      parsed.data.isTestAccount !== undefined ||
      (parsed.data.role && parsed.data.role !== target.role) ||
      fullNameChanged ||
      usernameChanged
    ) {
      tagsToBust.push(CACHE_TAGS.classes, CACHE_TAGS.registerClasses);
    }
    if (parsed.data.status || (parsed.data.role && parsed.data.role !== target.role)) {
      tagsToBust.push(CACHE_TAGS.studentStatusCounts);
    }
    if (parsed.data.isTestAccount !== undefined) {
      tagsToBust.push(CACHE_TAGS.testAccountStats);
    }
    if (
      parsed.data.isPremium !== undefined ||
      parsed.data.isTestAccount !== undefined ||
      parsed.data.status ||
      fullNameChanged ||
      usernameChanged
    ) {
      tagsToBust.push(CACHE_TAGS.leaderboard, CACHE_TAGS.homePublic);
    }
    if (tagsToBust.length > 0) {
      revalidateCacheTagsNow(...tagsToBust);
    }

    let approvalEmailSent = false;
    let approvalEmailStatus: string | null = null;
    const approvalEmailTarget =
      target.status === "PENDING" && updated.status === "ACTIVE"
        ? updated.email || null
        : null;
    if (target.status === "PENDING" && updated.status === "ACTIVE" && updated.email) {
      const appMail = await sendAccountApprovedEmail({
        userId: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        username: updated.username,
        isAutoIssuedTempPassword: Boolean(autoTempPasswordForApproved),
        tempPassword: autoTempPasswordForApproved,
      }).catch(() => ({ delivered: false, status: "FAILED" }));
      approvalEmailSent = appMail.delivered;
      approvalEmailStatus = appMail.status;
    } else if (target.status === "PENDING" && updated.status === "ACTIVE") {
      approvalEmailStatus = "NO_EMAIL";
    }

    return NextResponse.json({
      user: updated,
      premiumBonusGranted,
      premiumBonusCoinsAwarded: premiumBonusGranted
        ? PREMIUM_WELCOME_BONUS_COINS
        : 0,
      giftedCoinsAmount: parsed.data.giftCoinsAmount ?? 0,
      resetPassword: newPlainPassword,
      emailSent: resetEmailSent,
      emailTargetMasked: resetEmailTargetMasked,
      emailStatus: resetEmailStatus,
      approvalEmailSent,
      approvalEmailStatus,
      approvalEmailTarget,
      message:
        target.status === "PENDING" && updated.status === "ACTIVE"
          ? `Đã duyệt tài khoản ${updated.username} thành công.`
          : parsed.data.giftCoinsAmount
          ? `Đã tặng +${parsed.data.giftCoinsAmount.toLocaleString(
              "vi-VN"
            )} Xu Chăm cho ${updated.fullName} (${updated.username})!`
          : "Cập nhật tài khoản thành công.",
    });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "CLASS_NOT_FOUND") {
        return NextResponse.json(
          { error: "Một trong các lớp được chọn không tồn tại." },
          { status: 400 }
        );
      }
      if (err.message.startsWith("CLASS_FULL:")) {
        const [, code, cap] = err.message.split(":");
        return NextResponse.json(
          { error: `Lớp ${code} đã đạt sĩ số tối đa (${cap} học sinh).` },
          { status: 409 }
        );
      }
    }
    throw err;
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (id === guard.user.id) {
    return NextResponse.json(
      { error: "Không thể tự xóa tài khoản Quản trị viên đang đăng nhập." },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      status: true,
      _count: {
        select: {
          attempts: { where: { deletedAt: null } },
          createdExams: true,
        },
      },
    },
  });

  if (!target) {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản." },
      { status: 404 }
    );
  }

  if (target._count.createdExams > 0) {
    return NextResponse.json(
      {
        error: `Tài khoản ${target.username} đã tạo ${target._count.createdExams} đề kiểm tra nên chưa thể xóa trực tiếp. Hãy xóa hoặc chuyển quyền các đề đó trước.`,
      },
      { status: 400 }
    );
  }

  await prisma.user.delete({ where: { id } });
  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.registerClasses,
    CACHE_TAGS.studentStatusCounts,
    CACHE_TAGS.testAccountStats,
    CACHE_TAGS.leaderboard,
    CACHE_TAGS.homePublic
  );

  await recordAccessLog({
    userId: guard.user.id,
    username: guard.user.username,
    action: target.status === "PENDING" ? "ADMIN_REJECT_USER" : "ADMIN_DELETE_USER",
    detail:
      target.status === "PENDING"
        ? `Từ chối và xóa yêu cầu đăng ký chờ duyệt: ${target.username} (${target.fullName})`
        : `Xóa tài khoản ${target.username} (${target.fullName}, ${target.role}, ${target._count.attempts} lượt làm bài)`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    message:
      target.status === "PENDING"
        ? `Đã từ chối yêu cầu đăng ký của ${target.username}.`
        : `Đã xóa vĩnh viễn tài khoản ${target.username} (${target.fullName})${
            target._count.attempts > 0
              ? ` cùng ${target._count.attempts} lượt làm bài liên quan`
              : ""
          }.`,
  });
}
