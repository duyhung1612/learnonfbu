import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
  validateRealVietnameseFullName,
} from "@/lib/auth/password";
import { validateStudentCode } from "@/lib/auth/password-policy";
import {
  checkClassJoinError,
  validateAndCheckStudentOrder,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
} from "@/lib/class-service";
import { extractClientIp, extractXffChain, recordAccessLogAsync } from "@/lib/access-log";
import {
  createDedupedUserNotifications,
  notifyAllAdmins,
} from "@/lib/account-lifecycle";
import { normalizeOptionalEmail } from "@/lib/email";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Họ và tên phải có ít nhất 2 ký tự.")
      .max(100, "Họ và tên quá dài."),
    username: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const res = validateStudentCode(val);
        if (!res.valid) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              res.error ||
              "Mã sinh viên (MSV) không đúng định dạng (6–20 ký tự viết liền không dấu, có chữ số).",
          });
        }
      }),
    gender: z.enum(["MALE", "FEMALE"]).optional(),
    email: z
      .string({ error: "Vui lòng nhập địa chỉ Gmail để dùng lấy lại mật khẩu khi quên." })
      .trim()
      .min(1, "Vui lòng nhập địa chỉ Gmail để dùng lấy lại mật khẩu khi quên.")
      .email("Địa chỉ Gmail không hợp lệ. Vui lòng nhập đúng định dạng (VD: nguyenvana@gmail.com).")
      .max(120, "Gmail tối đa 120 ký tự."),
    classId: z.string().optional().nullable(),
    studentOrder: z
      .union([z.coerce.number().int(), z.literal(""), z.null(), z.undefined()])
      .optional(),
    password: z
      .string()
      .min(8, STRONG_PASSWORD_MESSAGE)
      .max(100, "Mật khẩu quá dài.")
      .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu xác nhận."),
    turnstileToken: z.string().optional().nullable(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  try {
    const ipAddress = extractClientIp(request);
    const xffChain = extractXffChain(request);
    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin đăng ký không hợp lệ." },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: ipAddress,
    });
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || "Xác minh bảo mật thất bại." },
        { status: 400 }
      );
    }

    const rateIpKey = ipAddress && ipAddress !== "unknown" ? ipAddress : "unknown";
    const burst = await consumeDistributedRateLimit({
      key: `register_ip:${rateIpKey}`,
      maxRequests: rateIpKey === "unknown" ? 10 : 20,
      windowMs: 60_000,
    });
    if (!burst.allowed) {
      return burstRateLimitResponse(
        "Quá nhiều yêu cầu đăng ký từ địa chỉ mạng này. Vui lòng thử lại sau ít giây.",
        burst.retryAfterSeconds
      );
    }
    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const recentRegistrations = await prisma.accessLog.count({
      where: {
        action: "REGISTER_PENDING",
        ipAddress: ipAddress && ipAddress !== "unknown" ? ipAddress : "unknown",
        createdAt: { gte: windowStart },
      },
    });
    if (recentRegistrations >= 20) {
      return NextResponse.json(
        {
          error:
            "Địa chỉ mạng đã gửi quá nhiều yêu cầu đăng ký trong thời gian ngắn. Vui lòng thử lại sau 10 phút.",
        },
        { status: 429 }
      );
    }

    const username = normalizeUsername(parsed.data.username);
    const fullName = normalizeVietnameseFullName(parsed.data.fullName);
    const fullNameError = validateRealVietnameseFullName(fullName);
    if (fullNameError) {
      return NextResponse.json({ error: fullNameError }, { status: 400 });
    }
    const normalizedEmail = normalizeOptionalEmail(parsed.data.email);
    if (!normalizedEmail) {
      return NextResponse.json(
        {
          error:
            "Vui lòng nhập địa chỉ Gmail hợp lệ để nhận thông báo và lấy lại mật khẩu khi quên.",
        },
        { status: 400 }
      );
    }

    const [existing, existingEmailUser, cls, passwordHash] = await Promise.all([
      prisma.user.findUnique({
        where: { username },
        select: { id: true, status: true },
      }),
      prisma.user.findFirst({
        where: {
          email: { equals: normalizedEmail, mode: "insensitive" },
          deletedAt: null,
        },
        select: { id: true },
      }),
      parsed.data.classId
        ? prisma.class.findUnique({
            where: { id: parsed.data.classId },
            select: {
              id: true,
              code: true,
              teacherId: true,
              isOpen: true,
              maxCapacity: true,
              _count: {
                select: VISIBLE_ENROLLMENT_COUNT_SELECT,
              },
            },
          })
        : Promise.resolve(null),
      hashPassword(parsed.data.password),
    ]);

    if (existing) {
      return NextResponse.json(
        {
          error:
            "Mã sinh viên này đã được đăng ký hoặc hiện không khả dụng. Vui lòng quay lại trang Đăng nhập hoặc liên hệ Quản trị viên để được hỗ trợ.",
        },
        { status: 409 }
      );
    }

    if (existingEmailUser) {
      return NextResponse.json(
        {
          error:
            "Địa chỉ Gmail này đã được dùng cho một tài khoản khác trên hệ thống. Vui lòng dùng Gmail riêng của bạn hoặc Quên mật khẩu để khôi phục tài khoản cũ.",
        },
        { status: 409 }
      );
    }

    if (parsed.data.classId && !cls) {
      return NextResponse.json(
        { error: "Lớp học bạn chọn không tồn tại." },
        { status: 400 }
      );
    }

    if (cls) {
      const joinErr = checkClassJoinError({
        code: cls.code,
        isOpen: cls.isOpen,
        maxCapacity: cls.maxCapacity,
        currentCount: cls._count.enrollments,
      });
      if (joinErr) {
        return NextResponse.json({ error: joinErr }, { status: 409 });
      }
    }

    const normalizedOrder =
      parsed.data.studentOrder === undefined ||
      parsed.data.studentOrder === null ||
      parsed.data.studentOrder === ""
        ? null
        : Number(parsed.data.studentOrder);

    const created = await prisma.$transaction(async (tx) => {
      if (cls) {
        await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${cls.id} FOR UPDATE`;
        const freshCls = await tx.class.findUnique({
          where: { id: cls.id },
          select: {
            code: true,
            isOpen: true,
            maxCapacity: true,
            _count: {
              select: VISIBLE_ENROLLMENT_COUNT_SELECT,
            },
          },
        });
        if (!freshCls) {
          throw new Error("CLASS_NOT_FOUND");
        }
        const txJoinErr = checkClassJoinError({
          code: freshCls.code,
          isOpen: freshCls.isOpen,
          maxCapacity: freshCls.maxCapacity,
          currentCount: freshCls._count.enrollments,
        });
        if (txJoinErr) {
          throw new Error(`JOIN_ERR:${txJoinErr}`);
        }

        const orderErr = await validateAndCheckStudentOrder(tx, {
          classId: cls.id,
          classCode: freshCls.code,
          maxCapacity: freshCls.maxCapacity,
          studentOrder: normalizedOrder,
          includeStudentIdentity: false,
        });
        if (orderErr) {
          throw new Error(`ORDER_ERR:${orderErr.status}:${orderErr.error}`);
        }
      }

      return tx.user.create({
        data: {
          fullName,
          username,
          email: normalizedEmail,
          passwordHash,
          role: "STUDENT",
          status: "PENDING",
          registrationSource: "WEB_DIRECT",
          gender: parsed.data.gender || "MALE",
          isDefaultPassword: false,
          ...(cls
            ? {
                enrollments: {
                  create: [
                    {
                      classId: cls.id,
                      studentOrder: normalizedOrder,
                      approvalStatus: "PENDING",
                      requestSource: "WEB_DIRECT",
                      requestedAt: new Date(),
                      requestName: fullName,
                      requestEmail: normalizedEmail,
                    },
                  ],
                },
              }
            : {}),
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          status: true,
        },
      });
    });

  revalidateCacheTagsNow(CACHE_TAGS.studentStatusCounts);

    recordAccessLogAsync({
      userId: created.id,
      username: created.username,
      action: "REGISTER_PENDING",
      detail: `Sinh viên tự đăng ký (${created.fullName}), đang chờ duyệt`,
      ipAddress,
      xffChain,
    });

    const classSuffix = cls ? ` (xin vào lớp ${cls.code})` : "";
    await notifyAllAdmins({
      type: "ADMIN_REGISTER_PENDING",
      title: `Đăng ký chờ duyệt: ${created.fullName} (${created.username})`,
      message: `Sinh viên ${created.fullName} (${created.username}) vừa đăng ký tài khoản mới${classSuffix} và đang chờ duyệt.`,
      actionUrl: `/admin/users?status=PENDING&q=${encodeURIComponent(created.username)}&highlightUser=${encodeURIComponent(created.username)}`,
      refId: `reg_pending:${created.id}`,
    });
    if (cls?.teacherId) {
      await createDedupedUserNotifications([
        {
          userId: cls.teacherId,
          type: "TEACHER_REGISTER_PENDING",
          title: `Đăng ký chờ duyệt lớp ${cls.code}: ${created.fullName} (${created.username})`,
          message: `Sinh viên ${created.fullName} (${created.username}) vừa đăng ký tài khoản xin vào lớp ${cls.code} và đang chờ duyệt.`,
          actionUrl: `/teacher/students?status=PENDING&q=${encodeURIComponent(created.username)}&highlightUser=${encodeURIComponent(created.username)}`,
          refId: `reg_pending:${created.id}`,
        },
      ]);
    }

    return NextResponse.json(
      {
        user: created,
        requiresApproval: true,
        message:
          "Đã nhận yêu cầu đăng ký! Tài khoản và yêu cầu vào lớp của bạn đang chờ Admin hoặc giảng viên phụ trách duyệt. Bạn chưa thể vào lớp/làm bài cho đến khi được duyệt. Cần hỗ trợ, liên hệ CSKH/Zalo 0356458178.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        {
          error:
            "Mã sinh viên hoặc Gmail đã được đăng ký trước đó. Vui lòng kiểm tra lại.",
        },
        { status: 409 }
      );
    }
    if (err instanceof Error) {
      if (err.message === "CLASS_NOT_FOUND") {
        return NextResponse.json(
          { error: "Lớp học bạn chọn không tồn tại." },
          { status: 400 }
        );
      }
      if (err.message.startsWith("JOIN_ERR:")) {
        return NextResponse.json(
          { error: err.message.slice("JOIN_ERR:".length) },
          { status: 409 }
        );
      }
      if (err.message.startsWith("ORDER_ERR:")) {
        const rest = err.message.slice("ORDER_ERR:".length);
        const sepIdx = rest.indexOf(":");
        const code = Number(rest.slice(0, sepIdx)) || 400;
        const msg = rest.slice(sepIdx + 1);
        return NextResponse.json({ error: msg }, { status: code });
      }
    }
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Không thể đăng ký tài khoản lúc này. Vui lòng thử lại sau." },
      { status: 500 }
    );
  }
}
