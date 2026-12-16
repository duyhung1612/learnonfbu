import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import { findUserCreationConflicts } from "@/lib/admin-user-create";
import { resolveImportClassTokens } from "@/lib/admin-user-import";
import { checkClassJoinError } from "@/lib/class-service";
import { sendAdminCreatedAccountEmail } from "@/lib/email";
import {
  extractWebhookSecretFromHeaders,
  parseGoogleFormRegisterPayload,
  safeCompareWebhookSecret,
} from "@/lib/google-form-register";
import {
  extractClientIp,
  extractClientIpInfo,
  recordAccessLogAsync,
} from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `gform_register:${ip}`,
    maxRequests: 120,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Quá nhiều yêu cầu tạo tài khoản từ địa chỉ này. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const expectedSecret =
    process.env.GOOGLE_FORM_WEBHOOK_SECRET?.trim().replace(/^["']|["']$/g, "") ||
    "";
  if (!expectedSecret) {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Chưa cấu hình khóa bí mật trên máy chủ",
        message:
          "Chưa cấu hình biến môi trường GOOGLE_FORM_WEBHOOK_SECRET trên máy chủ.",
      },
      { status: 503 }
    );
  }

  const providedSecret = extractWebhookSecretFromHeaders(request.headers);
  if (!safeCompareWebhookSecret(providedSecret, expectedSecret)) {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Sai khóa bí mật",
        message: "Khóa bí mật không hợp lệ.",
      },
      { status: 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Dữ liệu JSON gửi lên không hợp lệ",
        message: "Dữ liệu JSON gửi lên không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const parsed = parseGoogleFormRegisterPayload(rawBody);
  if (!parsed.ok) {
    const msg = parsed.errors.join(" | ");
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: `Lỗi: ${msg}`,
        message: msg,
        errors: parsed.errors,
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  try {
    const dbClasses = await prisma.class.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        isOpen: true,
        maxCapacity: true,
        teacherId: true,
      },
      orderBy: { code: "asc" },
    });

    const classResolution = resolveImportClassTokens(
      data.rawClassesText,
      dbClasses
    );
    if (!classResolution.ok || classResolution.classes.length === 0) {
      const reasons = !classResolution.ok
        ? classResolution.reasons
        : ["Không tìm thấy lớp tiếng Anh nào khớp với dữ liệu gửi lên."];
      const msg = reasons.join(" | ");
      return NextResponse.json(
        {
          ok: false,
          status: "ERROR",
          sheetStatus: `Lỗi: ${msg}`,
          message: msg,
          errors: reasons,
        },
        { status: 400 }
      );
    }

    const conflicts = await findUserCreationConflicts(prisma, {
      username: data.username,
      email: data.email,
    });

    const usernameConflict = conflicts.find((c) => c.field === "username");
    if (usernameConflict) {
      return NextResponse.json(
        {
          ok: true,
          status: "EXISTS",
          sheetStatus: "Đã tồn tại",
          message: `Tài khoản với MSSV "${data.username}" đã tồn tại (${usernameConflict.conflictUser.fullName}), không tạo lại.`,
          username: usernameConflict.conflictUser.username,
        },
        { status: 409 }
      );
    }

    const emailConflict = conflicts.find((c) => c.field === "email");
    if (emailConflict) {
      return NextResponse.json(
        {
          ok: false,
          status: "ERROR",
          sheetStatus: `Lỗi: ${emailConflict.message}`,
          message: emailConflict.message,
          errors: [emailConflict.message],
        },
        { status: 400 }
      );
    }

    const resolvedClasses = classResolution.classes;
    const tempPassword = generateRandomTempPassword(10);
    const passwordHash = await hashPassword(tempPassword);

    let createdUserId = "";
    const assignedClassLabels: string[] = [];

    try {
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            fullName: data.fullName,
            username: data.username,
            email: data.email,
            major: data.major,
            passwordHash,
            role: Role.STUDENT,
            status: "ACTIVE",
            approvedAt: new Date(),
            isDefaultPassword: true,
            mustChangePassword: true,
            mustCompleteProfile: false,
          },
          select: { id: true },
        });
        createdUserId = user.id;

        for (const targetCls of resolvedClasses) {
          await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${targetCls.id} FOR UPDATE`;
          const freshCls = await tx.class.findUnique({
            where: { id: targetCls.id },
            include: {
              _count: {
                select: {
                  enrollments: {
                    where: { student: { isTestAccount: false } },
                  },
                },
              },
            },
          });
          if (!freshCls) {
            throw new Error(
              `CLASS_NOT_FOUND:Lớp ${targetCls.code} không còn tồn tại trên hệ thống.`
            );
          }

          const joinErr = checkClassJoinError({
            code: freshCls.code,
            isOpen: freshCls.isOpen,
            maxCapacity: freshCls.maxCapacity,
            currentCount: freshCls._count.enrollments,
          });
          if (joinErr) {
            throw new Error(`CLASS_CAPACITY:${joinErr}`);
          }

          await tx.classEnrollment.create({
            data: {
              classId: freshCls.id,
              studentId: user.id,
              batchId: null,
              expiresAt: null,
            },
          });
          assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
        }
      });
    } catch (txErr) {
      if (txErr instanceof Error) {
        if (txErr.message.startsWith("CLASS_CAPACITY:")) {
          const msg = txErr.message.slice("CLASS_CAPACITY:".length);
          return NextResponse.json(
            {
              ok: false,
              status: "ERROR",
              sheetStatus: `Lỗi: ${msg}`,
              message: msg,
              errors: [msg],
            },
            { status: 400 }
          );
        }
        if (txErr.message.startsWith("CLASS_NOT_FOUND:")) {
          const msg = txErr.message.slice("CLASS_NOT_FOUND:".length);
          return NextResponse.json(
            {
              ok: false,
              status: "ERROR",
              sheetStatus: `Lỗi: ${msg}`,
              message: msg,
              errors: [msg],
            },
            { status: 400 }
          );
        }
      }

      if (
        txErr instanceof Prisma.PrismaClientKnownRequestError &&
        txErr.code === "P2002"
      ) {
        const existingByUsername = await prisma.user.findFirst({
          where: { username: { equals: data.username, mode: "insensitive" } },
          select: { username: true, fullName: true },
        });
        if (existingByUsername) {
          return NextResponse.json(
            {
              ok: true,
              status: "EXISTS",
              sheetStatus: "Đã tồn tại",
              message: `Tài khoản với MSSV "${existingByUsername.username}" đã tồn tại (${existingByUsername.fullName}), không tạo lại.`,
              username: existingByUsername.username,
            },
            { status: 409 }
          );
        }
        const msg = `Gmail "${data.email}" đã được dùng cho tài khoản khác.`;
        return NextResponse.json(
          {
            ok: false,
            status: "ERROR",
            sheetStatus: `Lỗi: ${msg}`,
            message: msg,
            errors: [msg],
          },
          { status: 400 }
        );
      }

      throw txErr;
    }

    try {
      revalidateTag("classes", { expire: 0 });
      revalidateTag("home-public", { expire: 0 });
    } catch {
      // Ignore outside Next request cache context
    }

    const emailRes = await sendAdminCreatedAccountEmail({
      userId: createdUserId,
      email: data.email,
      fullName: data.fullName,
      username: data.username,
      tempPassword,
      role: Role.STUDENT,
      major: data.major,
      classLabels: assignedClassLabels,
    });

    const classCodes = resolvedClasses.map((c) => c.code);
    const sheetRowNote = data.sheetRow ? ` · Dòng Sheet #${data.sheetRow}` : "";
    recordAccessLogAsync({
      username: "GOOGLE_FORM_WEBHOOK",
      action: "GOOGLE_FORM_AUTO_CREATE_USER",
      detail: `Tự động tạo TK sinh viên ${data.fullName} (${data.username}) · Lớp: ${classCodes.join(", ")} · Gmail: ${data.email} (${emailRes.delivered ? "Đã gửi mật khẩu tạm" : `Lỗi gửi mail: ${emailRes.status}`})${sheetRowNote}`,
      ...extractClientIpInfo(request),
    });

    const sheetStatus = emailRes.delivered
      ? "Đã tạo"
      : `Đã tạo (chưa gửi được Gmail: ${emailRes.error || emailRes.status})`;

    return NextResponse.json(
      {
        ok: true,
        status: "CREATED",
        sheetStatus,
        message: emailRes.delivered
          ? `Đã tạo tài khoản ${data.username} vào lớp ${classCodes.join(", ")} và gửi mật khẩu tạm tới ${data.email}.`
          : `Đã tạo tài khoản ${data.username} vào lớp ${classCodes.join(", ")}, nhưng chưa gửi được Gmail (${emailRes.error || emailRes.status}).`,
        account: {
          userId: createdUserId,
          username: data.username,
          fullName: data.fullName,
          email: data.email,
          major: data.major,
          classes: classCodes,
        },
        emailSent: emailRes.delivered,
        emailStatus: emailRes.status,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Google Form webhook error:", err);
    return NextResponse.json(
      {
        ok: false,
        status: "ERROR",
        sheetStatus: "Lỗi: Máy chủ xử lý thất bại, vui lòng thử lại sau",
        message: "Không thể tạo tài khoản lúc này do lỗi máy chủ.",
      },
      { status: 500 }
    );
  }
}
