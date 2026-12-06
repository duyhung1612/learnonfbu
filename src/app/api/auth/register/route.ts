import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { hashPassword, normalizeUsername } from "@/lib/auth/password";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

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
    classId: z.string().optional().nullable(),
    password: z
      .string()
      .min(6, "Mật khẩu phải có ít nhất 6 ký tự.")
      .max(100, "Mật khẩu quá dài."),
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu xác nhận."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin đăng ký không hợp lệ." },
        { status: 400 }
      );
    }

    const username = normalizeUsername(parsed.data.username);
    const ipAddress = extractClientIp(request);

    const existing = await prisma.user.findUnique({
      where: { username },
      select: { id: true, status: true },
    });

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

    let validClassId: string | null = null;
    if (parsed.data.classId) {
      const cls = await prisma.class.findUnique({
        where: { id: parsed.data.classId },
        select: { id: true },
      });
      if (!cls) {
        return NextResponse.json(
          { error: "Lớp học bạn chọn không tồn tại." },
          { status: 400 }
        );
      }
      validClassId = cls.id;
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: parsed.data.fullName.trim(),
          username,
          passwordHash,
          role: "STUDENT",
          status: "PENDING",
          isDefaultPassword: false,
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          status: true,
        },
      });

      if (validClassId) {
        await tx.classEnrollment.create({
          data: {
            classId: validClassId,
            studentId: user.id,
          },
        });
      }

      return user;
    });

    await recordAccessLog({
      userId: created.id,
      username: created.username,
      action: "REGISTER_PENDING",
      detail: `Học sinh tự đăng ký (${created.fullName}), đang chờ duyệt`,
      ipAddress,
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
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Không thể đăng ký tài khoản lúc này. Vui lòng thử lại sau." },
      { status: 500 }
    );
  }
}
