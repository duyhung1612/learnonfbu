import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
} from "@/lib/auth/password";
import {
  checkClassJoinError,
  validateAndCheckStudentOrder,
} from "@/lib/class-service";
import { extractClientIp, extractXffChain, recordAccessLogAsync } from "@/lib/access-log";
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
      .min(3, "Mã sinh viên (MSSV) phải có ít nhất 3 ký tự.")
      .max(30, "Mã sinh viên tối đa 30 ký tự.")
      .regex(
        /^[A-Za-z0-9_-]+$/,
        "Mã sinh viên chỉ được chứa chữ cái không dấu, chữ số, dấu gạch ngang (-) hoặc gạch dưới (_)."
      ),
    gender: z.enum(["MALE", "FEMALE"]).optional(),
    email: z
      .string()
      .trim()
      .email("Địa chỉ email không hợp lệ.")
      .max(120, "Email tối đa 120 ký tự.")
      .optional()
      .or(z.literal(""))
      .nullable(),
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

    if (ipAddress && ipAddress !== "unknown") {
      const burst = await consumeDistributedRateLimit({
        key: `register_ip:${ipAddress}`,
        maxRequests: 20,
        windowMs: 60_000,
      });
      if (!burst.allowed) {
        return burstRateLimitResponse(
          "Quá nhiều yêu cầu đăng ký từ địa chỉ mạng này. Vui lòng thử lại sau ít giây.",
          burst.retryAfterSeconds
        );
      }
    }
    if (ipAddress && ipAddress !== "unknown") {
      const windowStart = new Date(Date.now() - 10 * 60 * 1000);
      const recentRegistrations = await prisma.accessLog.count({
        where: {
          action: "REGISTER_PENDING",
          ipAddress,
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
    }

    const username = normalizeUsername(parsed.data.username);
    const fullName = normalizeVietnameseFullName(parsed.data.fullName);

    const [existing, cls, passwordHash] = await Promise.all([
      prisma.user.findUnique({
        where: { username },
        select: { id: true, status: true },
      }),
      parsed.data.classId
        ? prisma.class.findUnique({
            where: { id: parsed.data.classId },
            select: {
              id: true,
              code: true,
              isOpen: true,
              maxCapacity: true,
              _count: {
                select: {
                  enrollments: { where: { student: { isTestAccount: false } } },
                },
              },
            },
          })
        : Promise.resolve(null),
      hashPassword(parsed.data.password),
    ]);

    if (existing) {
      if (existing.status === "PENDING") {
        return NextResponse.json(
          {
            error: `Mã sinh viên "${username}" đã đăng ký và đang chờ Quản trị viên duyệt. Mỗi mã sinh viên chỉ được đăng ký một lần.`,
          },
          { status: 409 }
        );
      }
      if (existing.status === "LOCKED") {
        return NextResponse.json(
          {
            error: `Tài khoản mang mã sinh viên "${username}" hiện đang bị khóa. Vui lòng liên hệ Quản trị viên.`,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        {
          error: `Mã sinh viên "${username}" đã có tài khoản trong hệ thống. Mỗi mã sinh viên chỉ được đăng ký một lần — vui lòng quay lại trang Đăng nhập.`,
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
              select: {
                enrollments: { where: { student: { isTestAccount: false } } },
              },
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
          email: parsed.data.email?.trim()
            ? parsed.data.email.trim().toLowerCase()
            : null,
          passwordHash,
          role: "STUDENT",
          status: "PENDING",
          gender: parsed.data.gender || "MALE",
          isDefaultPassword: false,
          ...(cls
            ? {
                enrollments: {
                  create: [{ classId: cls.id, studentOrder: normalizedOrder }],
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

    if (cls) {
      revalidateTag("classes", { expire: 0 });
    }

    recordAccessLogAsync({
      userId: created.id,
      username: created.username,
      action: "REGISTER_PENDING",
      detail: `Học sinh tự đăng ký (${created.fullName}), đang chờ duyệt`,
      ipAddress,
      xffChain,
    });

    return NextResponse.json(
      {
        user: created,
        message:
          "Đăng ký tài khoản thành công! Tài khoản của bạn đang ở trạng thái chờ duyệt. Bạn chỉ có thể đăng nhập và vào làm bài sau khi Quản trị viên phê duyệt.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        {
          error:
            "Mã sinh viên hoặc số thứ tự (STT) trong lớp đã có người đăng ký. Vui lòng kiểm tra lại.",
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
