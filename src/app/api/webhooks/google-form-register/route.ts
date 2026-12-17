import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  generateRandomTempPassword,
  hashPassword,
} from "@/lib/auth/password";
import {
  getGoogleFormProtectionState,
} from "@/lib/app-settings";
import { resolveImportClassTokens } from "@/lib/admin-user-import";
import { checkClassJoinError } from "@/lib/class-service";
import { sendAdminCreatedAccountEmail } from "@/lib/email";
import {
  buildGoogleFormIdempotencyKey,
  extractWebhookSecretFromHeaders,
  formatGoogleFormErrorVi,
  GOOGLE_FORM_ALLOWED_CLASS_CODES,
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

const FINALIZED_OUTCOMES = new Set([
  "CREATED",
  "EXISTS",
  "NEEDS_ADMIN_REVIEW",
  "PENDING_ADMIN",
]);

const SPIKE_ERROR_OUTCOMES = [
  "REJECTED",
  "NEEDS_ADMIN_REVIEW",
  "RATE_LIMITED",
] as const;

async function recordSubmissionLog(params: {
  idempotencyKey: string;
  sheetRow?: number | null;
  submittedAt?: string | null;
  username?: string | null;
  fullName?: string | null;
  email?: string | null;
  major?: string | null;
  classesRaw?: string | null;
  outcome: string;
  sheetStatus: string;
  reason?: string | null;
  emailSent?: boolean;
  createdUserId?: string | null;
  ipAddress?: string | null;
  skipIfFinalized?: boolean;
}) {
  try {
    if (params.skipIfFinalized) {
      const existing = await prisma.googleFormSubmissionLog.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
        select: { outcome: true },
      });
      if (existing && FINALIZED_OUTCOMES.has(existing.outcome)) {
        return;
      }
    }

    await prisma.googleFormSubmissionLog.upsert({
      where: { idempotencyKey: params.idempotencyKey },
      create: {
        idempotencyKey: params.idempotencyKey,
        sheetRow: params.sheetRow ?? null,
        submittedAt: params.submittedAt ?? null,
        username: params.username || null,
        fullName: params.fullName || null,
        email: params.email || null,
        major: params.major || null,
        classesRaw: params.classesRaw || null,
        outcome: params.outcome,
        sheetStatus: params.sheetStatus,
        reason: params.reason || null,
        emailSent: Boolean(params.emailSent),
        createdUserId: params.createdUserId || null,
        ipAddress: params.ipAddress || null,
      },
      update: {
        sheetRow: params.sheetRow ?? null,
        submittedAt: params.submittedAt ?? null,
        username: params.username || null,
        fullName: params.fullName || null,
        email: params.email || null,
        major: params.major || null,
        classesRaw: params.classesRaw || null,
        outcome: params.outcome,
        sheetStatus: params.sheetStatus,
        reason: params.reason || null,
        emailSent: Boolean(params.emailSent),
        createdUserId: params.createdUserId || null,
        ipAddress: params.ipAddress || null,
      },
    });
  } catch {
    // Không để lỗi ghi nhật ký làm sập webhook
  }
}

async function maybeAutoPauseOnSpamSpike(
  ipAddress: string,
  xffChain?: string | null
) {
  try {
    const now = Date.now();
    const tenMinutesAgo = new Date(now - 10 * 60_000);
    const twoMinutesAgo = new Date(now - 2 * 60_000);

    const [recent10mErrors, recent2mErrors] = await Promise.all([
      prisma.googleFormSubmissionLog.count({
        where: {
          outcome: { in: [...SPIKE_ERROR_OUTCOMES] },
          createdAt: { gte: tenMinutesAgo },
        },
      }),
      prisma.googleFormSubmissionLog.count({
        where: {
          outcome: { in: [...SPIKE_ERROR_OUTCOMES] },
          createdAt: { gte: twoMinutesAgo },
        },
      }),
    ]);

    if (recent10mErrors < 15 && recent2mErrors < 8) {
      return false;
    }

    const pauseReason =
      recent2mErrors >= 8
        ? `Tự động tạm dừng: phát hiện ${recent2mErrors} yêu cầu lỗi/rác trong 2 phút qua.`
        : `Tự động tạm dừng: phát hiện ${recent10mErrors} yêu cầu lỗi/rác trong 10 phút qua.`;

    await prisma.appSetting.upsert({
      where: { id: "default" },
      update: {
        googleFormAutoCreateEnabled: false,
        googleFormAutoPausedAt: new Date(now),
        googleFormAutoPauseReason: pauseReason,
      },
      create: {
        id: "default",
        googleFormAutoCreateEnabled: false,
        googleFormAutoPausedAt: new Date(now),
        googleFormAutoPauseReason: pauseReason,
      },
    });

    try {
      revalidateTag("app-settings", { expire: 0 });
    } catch {
      // Ignore outside Next request cache context
    }

    recordAccessLogAsync({
      username: "GOOGLE_FORM_WEBHOOK",
      action: "GOOGLE_FORM_AUTO_PAUSED",
      detail: pauseReason,
      ipAddress,
      xffChain: xffChain ?? undefined,
    });

    return true;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const { ipAddress, xffChain } = extractClientIpInfo(request);
  const ip = extractClientIp(request) || ipAddress || "unknown";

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
    const authBurst = await consumeDistributedRateLimit({
      key: `gform_bad_secret:${ip}`,
      maxRequests: 10,
      windowMs: 60_000,
    });
    if (!authBurst.allowed) {
      return burstRateLimitResponse(
        "Quá nhiều lần gửi sai khóa bí mật.",
        authBurst.retryAfterSeconds
      );
    }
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

  const [ipBurst, globalMinuteBurst, globalHourBurst] = await Promise.all([
    consumeDistributedRateLimit({
      key: `gform_ip:${ip}`,
      maxRequests: 25,
      windowMs: 60_000,
    }),
    consumeDistributedRateLimit({
      key: "gform_global_min",
      maxRequests: 35,
      windowMs: 60_000,
    }),
    consumeDistributedRateLimit({
      key: "gform_global_hour",
      maxRequests: 180,
      windowMs: 3600_000,
    }),
  ]);

  if (!ipBurst.allowed || !globalMinuteBurst.allowed || !globalHourBurst.allowed) {
    const retryAfter = Math.max(
      ipBurst.retryAfterSeconds,
      globalMinuteBurst.retryAfterSeconds,
      globalHourBurst.retryAfterSeconds
    );
    await recordSubmissionLog({
      idempotencyKey: `ratelimit:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      outcome: "RATE_LIMITED",
      sheetStatus: `Lỗi: Vượt giới hạn tốc độ, thử lại sau ${retryAfter}s`,
      reason: "Quá nhiều yêu cầu trong thời gian ngắn",
      ipAddress: ip,
    });
    await maybeAutoPauseOnSpamSpike(ip, xffChain);
    return burstRateLimitResponse(
      "Hệ thống đang nhận quá nhiều yêu cầu tạo tài khoản cùng lúc. Vui lòng thử lại sau ít giây.",
      retryAfter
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

  // Kiểm tra trạng thái tạm dừng từ Admin (hoặc tự tạm dừng khi có bão rác)
  const protection = await getGoogleFormProtectionState();
  if (!protection.enabled) {
    const bodyObj =
      rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {};
    const preParsedRow =
      typeof bodyObj.sheetRow === "number" && Number.isInteger(bodyObj.sheetRow)
        ? bodyObj.sheetRow
        : null;
    const preSubmittedAt =
      typeof bodyObj.submittedAt === "string" ? bodyObj.submittedAt.trim() : null;
    const preKey = buildGoogleFormIdempotencyKey({
      spreadsheetId:
        typeof bodyObj.spreadsheetId === "string" ? bodyObj.spreadsheetId : null,
      sheetName: typeof bodyObj.sheetName === "string" ? bodyObj.sheetName : null,
      sheetRow: preParsedRow,
      submittedAt: preSubmittedAt,
      username: typeof bodyObj.mssv === "string" ? bodyObj.mssv : null,
      email: typeof bodyObj.email === "string" ? bodyObj.email : null,
      rawClassesText:
        typeof bodyObj.classes === "string" ? bodyObj.classes : null,
    });

    await recordSubmissionLog({
      idempotencyKey: preKey,
      sheetRow: preParsedRow,
      submittedAt: preSubmittedAt,
      username: typeof bodyObj.mssv === "string" ? bodyObj.mssv.slice(0, 40) : null,
      fullName:
        typeof bodyObj.fullName === "string" ? bodyObj.fullName.slice(0, 120) : null,
      email: typeof bodyObj.email === "string" ? bodyObj.email.slice(0, 120) : null,
      major: typeof bodyObj.major === "string" ? bodyObj.major.slice(0, 100) : null,
      classesRaw:
        typeof bodyObj.classes === "string" ? bodyObj.classes.slice(0, 200) : null,
      outcome: "PAUSED",
      sheetStatus: "Tạm dừng tự động (Chờ Admin bật lại)",
      reason: protection.pauseReason || "Admin đang tạm dừng tạo tự động",
      ipAddress: ip,
      skipIfFinalized: true,
    });

    return NextResponse.json(
      {
        ok: false,
        status: "PAUSED",
        sheetStatus: "Tạm dừng tự động (Chờ Admin bật lại)",
        message:
          protection.pauseReason ||
          "Chức năng tự động tạo tài khoản đang tạm dừng để bảo vệ hệ thống.",
      },
      { status: 503 }
    );
  }

  const parsed = parseGoogleFormRegisterPayload(rawBody);
  if (!parsed.ok) {
    const msg = parsed.errors.join(" | ");
    await recordSubmissionLog({
      idempotencyKey: parsed.snapshot.idempotencyKey,
      sheetRow: parsed.snapshot.sheetRow,
      submittedAt: parsed.snapshot.submittedAt,
      username: parsed.snapshot.username,
      fullName: parsed.snapshot.fullName,
      email: parsed.snapshot.email,
      major: parsed.snapshot.major,
      classesRaw: parsed.snapshot.rawClassesText,
      outcome: "REJECTED",
      sheetStatus: `Lỗi: ${msg}`,
      reason: msg,
      ipAddress: ip,
      skipIfFinalized: true,
    });
    recordAccessLogAsync({
      username: "GOOGLE_FORM_WEBHOOK",
      action: "GOOGLE_FORM_REJECTED",
      detail: `Từ chối dòng Google Form (${parsed.snapshot.username || "N/A"}): ${msg}`,
      ipAddress: ip,
      xffChain,
    });
    await maybeAutoPauseOnSpamSpike(ip, xffChain);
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
    // Khóa trùng theo từng dòng Sheet: đã xử lý chốt trước đó thì trả kết quả cũ ngay, không tạo lại và không gửi lại Gmail
    const priorLog = await prisma.googleFormSubmissionLog.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
      select: {
        outcome: true,
        sheetStatus: true,
        reason: true,
        username: true,
        fullName: true,
        emailSent: true,
      },
    });
    if (priorLog && FINALIZED_OUTCOMES.has(priorLog.outcome)) {
      const statusCode =
        priorLog.outcome === "EXISTS" || priorLog.outcome === "NEEDS_ADMIN_REVIEW"
          ? 409
          : priorLog.outcome === "PENDING_ADMIN"
          ? 202
          : 200;
      return NextResponse.json(
        {
          ok: priorLog.outcome !== "NEEDS_ADMIN_REVIEW",
          status: priorLog.outcome,
          sheetStatus: priorLog.sheetStatus,
          message:
            priorLog.reason ||
            `Dòng này đã được xử lý trước đó (${priorLog.sheetStatus}), không tạo lại và không gửi trùng Gmail.`,
          username: priorLog.username || data.username,
          emailSent: priorLog.emailSent,
          deduplicated: true,
        },
        { status: statusCode }
      );
    }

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
      await recordSubmissionLog({
        idempotencyKey: data.idempotencyKey,
        sheetRow: data.sheetRow,
        submittedAt: data.submittedAt,
        username: data.username,
        fullName: data.fullName,
        email: data.email,
        major: data.major,
        classesRaw: data.rawClassesText,
        outcome: "REJECTED",
        sheetStatus: `Lỗi: ${msg}`,
        reason: msg,
        ipAddress: ip,
      });
      await maybeAutoPauseOnSpamSpike(ip, xffChain);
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

    const disallowedClasses = classResolution.classes.filter(
      (c) => !GOOGLE_FORM_ALLOWED_CLASS_CODES.has(c.code.toUpperCase())
    );
    if (disallowedClasses.length > 0) {
      const msg = `Lớp ${disallowedClasses
        .map((c) => c.code)
        .join(", ")} không nằm trong danh sách lớp miễn phí cho phép tạo tự động từ Google Form.`;
      await recordSubmissionLog({
        idempotencyKey: data.idempotencyKey,
        sheetRow: data.sheetRow,
        submittedAt: data.submittedAt,
        username: data.username,
        fullName: data.fullName,
        email: data.email,
        major: data.major,
        classesRaw: data.rawClassesText,
        outcome: "REJECTED",
        sheetStatus: `Lỗi: ${msg}`,
        reason: msg,
        ipAddress: ip,
      });
      await maybeAutoPauseOnSpamSpike(ip, xffChain);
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

    // Chống chiếm tài khoản: kiểm tra MSSV đã tồn tại hay chưa
    const existingByUsername = await prisma.user.findFirst({
      where: { username: { equals: data.username, mode: "insensitive" } },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
      },
    });

    if (existingByUsername) {
      const existingEmailNorm = (existingByUsername.email || "")
        .trim()
        .toLowerCase();
      const submittedEmailNorm = data.email.trim().toLowerCase();

      if (existingEmailNorm && existingEmailNorm === submittedEmailNorm) {
        const msg = `Tài khoản với MSSV "${existingByUsername.username}" đã tồn tại (${existingByUsername.fullName}), không tạo lại và không gửi lại mật khẩu.`;
        await recordSubmissionLog({
          idempotencyKey: data.idempotencyKey,
          sheetRow: data.sheetRow,
          submittedAt: data.submittedAt,
          username: data.username,
          fullName: data.fullName,
          email: data.email,
          major: data.major,
          classesRaw: data.rawClassesText,
          outcome: "EXISTS",
          sheetStatus: "Đã tồn tại",
          reason: msg,
          createdUserId: existingByUsername.id,
          ipAddress: ip,
        });
        return NextResponse.json(
          {
            ok: true,
            status: "EXISTS",
            sheetStatus: "Đã tồn tại",
            message: msg,
            username: existingByUsername.username,
          },
          { status: 409 }
        );
      }

      const reviewReason = existingEmailNorm
        ? `MSSV "${existingByUsername.username}" đã có tài khoản gắn Gmail khác (${existingByUsername.email}). Không đổi Gmail và không gửi lại mật khẩu.`
        : `MSSV "${existingByUsername.username}" đã có tài khoản trên hệ thống nhưng chưa gắn Gmail. Cần Admin kiểm tra trực tiếp.`;
      const reviewSheetStatus = "Cần Admin kiểm tra (MSSV đã có tài khoản với Gmail khác)";

      await recordSubmissionLog({
        idempotencyKey: data.idempotencyKey,
        sheetRow: data.sheetRow,
        submittedAt: data.submittedAt,
        username: data.username,
        fullName: data.fullName,
        email: data.email,
        major: data.major,
        classesRaw: data.rawClassesText,
        outcome: "NEEDS_ADMIN_REVIEW",
        sheetStatus: reviewSheetStatus,
        reason: reviewReason,
        createdUserId: existingByUsername.id,
        ipAddress: ip,
      });

      recordAccessLogAsync({
        username: "GOOGLE_FORM_WEBHOOK",
        action: "GOOGLE_FORM_CONFLICT_EMAIL",
        detail: reviewReason,
        ipAddress: ip,
        xffChain,
      });
      await maybeAutoPauseOnSpamSpike(ip, xffChain);

      return NextResponse.json(
        {
          ok: false,
          status: "NEEDS_ADMIN_REVIEW",
          sheetStatus: reviewSheetStatus,
          message: reviewReason,
          username: existingByUsername.username,
        },
        { status: 409 }
      );
    }

    // Kiểm tra giới hạn 1 Gmail tối đa 2 MSSV khác nhau: từ mã thứ 3 trở đi đưa về PENDING chờ Admin, không tự phát mật khẩu
    const distinctAccountsWithSameEmail = await prisma.user.count({
      where: {
        email: { equals: data.email, mode: "insensitive" },
        NOT: { username: { equals: data.username, mode: "insensitive" } },
      },
    });

    const exceedsEmailLimit = distinctAccountsWithSameEmail >= 2;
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
            status: exceedsEmailLimit ? "PENDING" : "ACTIVE",
            approvedAt: exceedsEmailLimit ? null : new Date(),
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
        if (
          txErr.message.startsWith("CLASS_CAPACITY:") ||
          txErr.message.startsWith("CLASS_NOT_FOUND:")
        ) {
          const msg = txErr.message.split(":").slice(1).join(":");
          await recordSubmissionLog({
            idempotencyKey: data.idempotencyKey,
            sheetRow: data.sheetRow,
            submittedAt: data.submittedAt,
            username: data.username,
            fullName: data.fullName,
            email: data.email,
            major: data.major,
            classesRaw: data.rawClassesText,
            outcome: "REJECTED",
            sheetStatus: `Lỗi: ${msg}`,
            reason: msg,
            ipAddress: ip,
          });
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
        const racedUser = await prisma.user.findFirst({
          where: { username: { equals: data.username, mode: "insensitive" } },
          select: { id: true, username: true, fullName: true, email: true },
        });
        if (racedUser) {
          const sameMail =
            (racedUser.email || "").trim().toLowerCase() ===
            data.email.trim().toLowerCase();
          const outcome = sameMail ? "EXISTS" : "NEEDS_ADMIN_REVIEW";
          const sheetStatus = sameMail
            ? "Đã tồn tại"
            : "Cần Admin kiểm tra (MSSV đã có tài khoản với Gmail khác)";
          await recordSubmissionLog({
            idempotencyKey: data.idempotencyKey,
            sheetRow: data.sheetRow,
            submittedAt: data.submittedAt,
            username: data.username,
            fullName: data.fullName,
            email: data.email,
            major: data.major,
            classesRaw: data.rawClassesText,
            outcome,
            sheetStatus,
            reason: sheetStatus,
            createdUserId: racedUser.id,
            ipAddress: ip,
          });
          return NextResponse.json(
            {
              ok: sameMail,
              status: outcome,
              sheetStatus,
              message: `Tài khoản với MSSV "${racedUser.username}" đã tồn tại, không tạo lại.`,
              username: racedUser.username,
            },
            { status: 409 }
          );
        }
      }

      throw txErr;
    }

    try {
      revalidateTag("classes", { expire: 0 });
      revalidateTag("home-public", { expire: 0 });
    } catch {
      // Ignore outside Next request cache context
    }

    const classCodes = resolvedClasses.map((c) => c.code);
    const sheetRowNote = data.sheetRow ? ` · Dòng Sheet #${data.sheetRow}` : "";

    if (exceedsEmailLimit) {
      const pendingSheetStatus =
        "Chờ Admin duyệt (Gmail đã dùng cho quá 2 MSSV)";
      const pendingMsg = `Gmail ${data.email} đã gắn với ${distinctAccountsWithSameEmail} MSSV trước đó. Tài khoản ${data.username} đã được đưa về hàng Chờ duyệt để Admin kiểm tra và KHÔNG tự gửi mật khẩu.`;

      await recordSubmissionLog({
        idempotencyKey: data.idempotencyKey,
        sheetRow: data.sheetRow,
        submittedAt: data.submittedAt,
        username: data.username,
        fullName: data.fullName,
        email: data.email,
        major: data.major,
        classesRaw: data.rawClassesText,
        outcome: "PENDING_ADMIN",
        sheetStatus: pendingSheetStatus,
        reason: pendingMsg,
        emailSent: false,
        createdUserId,
        ipAddress: ip,
      });

      recordAccessLogAsync({
        username: "GOOGLE_FORM_WEBHOOK",
        action: "GOOGLE_FORM_PENDING_ADMIN",
        detail: `${pendingMsg}${sheetRowNote}`,
        ipAddress: ip,
        xffChain,
      });

      return NextResponse.json(
        {
          ok: true,
          status: "PENDING_ADMIN",
          sheetStatus: pendingSheetStatus,
          message: pendingMsg,
          account: {
            userId: createdUserId,
            username: data.username,
            fullName: data.fullName,
            email: data.email,
            major: data.major,
            classes: classCodes,
          },
          emailSent: false,
        },
        { status: 202 }
      );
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

    const friendlyEmailError = emailRes.delivered
      ? null
      : formatGoogleFormErrorVi(emailRes.error, emailRes.status);
    const sheetStatus = emailRes.delivered
      ? "Đã tạo"
      : `Đã tạo (chưa gửi được Gmail: ${friendlyEmailError || emailRes.status})`;

    await recordSubmissionLog({
      idempotencyKey: data.idempotencyKey,
      sheetRow: data.sheetRow,
      submittedAt: data.submittedAt,
      username: data.username,
      fullName: data.fullName,
      email: data.email,
      major: data.major,
      classesRaw: data.rawClassesText,
      outcome: "CREATED",
      sheetStatus,
      reason: emailRes.delivered
        ? "Tạo tài khoản và gửi mật khẩu tạm qua Gmail thành công"
        : friendlyEmailError || emailRes.error || emailRes.status,
      emailSent: emailRes.delivered,
      createdUserId,
      ipAddress: ip,
    });

    recordAccessLogAsync({
      username: "GOOGLE_FORM_WEBHOOK",
      action: "GOOGLE_FORM_AUTO_CREATE_USER",
      detail: `Tự động tạo TK sinh viên ${data.fullName} (${data.username}) · Lớp: ${classCodes.join(", ")} · Gmail: ${data.email} (${emailRes.delivered ? "Đã gửi mật khẩu tạm" : `Lỗi gửi mail: ${emailRes.status}`})${sheetRowNote}`,
      ipAddress: ip,
      xffChain,
    });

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
