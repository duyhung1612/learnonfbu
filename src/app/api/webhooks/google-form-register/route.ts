import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { getCachedClassesLite } from "@/lib/shared-cached-queries";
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
import {
  createDedupedUserNotifications,
  notifyAllAdmins,
} from "@/lib/account-lifecycle";
import { checkClassJoinError } from "@/lib/class-service";
import {
  checkGlobalEmailBurstPacing,
  isGmailQuotaExceededError,
  sendAdminCreatedAccountEmail,
  sendGoogleFormRecoveryAccountEmail,
} from "@/lib/email";
import { getGmailSafeLimits } from "@/lib/email-queue-policy";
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

    revalidateCacheTagsNow(CACHE_TAGS.appSettings);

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
  const rawBodyObj =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};
  const recoveryMode = rawBodyObj.recoveryMode === true;
  const retryMode = rawBodyObj.retryMode === true || recoveryMode;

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
      const canResumeUnsentRecovery =
        retryMode && priorLog.outcome === "CREATED" && !priorLog.emailSent;
      if (!canResumeUnsentRecovery) {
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
    }

    const dbClasses = await getCachedClassesLite();

    const classResolution = resolveImportClassTokens(
      data.rawClassesText,
      dbClasses
    );
    if (!classResolution.ok || classResolution.classes.length === 0) {
      const reasons = !classResolution.ok
        ? classResolution.reasons
        : ["Không tìm thấy lớp học nào khớp với dữ liệu gửi lên."];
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

    // Kiểm tra giá lớp trực tiếp từ DB (không dùng cache) để đảm bảo lớp có phí không bao giờ tự duyệt qua Form free
    const liveClassPrices = await prisma.class.findMany({
      where: { id: { in: classResolution.classes.map((c) => c.id) } },
      select: { id: true, code: true, materialPrice: true },
    });
    const paidClasses = liveClassPrices.filter((c) => (c.materialPrice ?? 0) > 0);
    if (paidClasses.length > 0) {
      const msg = `Lớp có phí (${paidClasses
        .map((c) => c.code)
        .join(", ")}) phải đăng ký theo luồng thanh toán hiện tại, không tự duyệt qua Google Form miễn phí.`;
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

    // Chống chiếm tài khoản: kiểm tra MSSV đã tồn tại hay chưa
    const existingByUsername = await prisma.user.findFirst({
      where: {
        username: { equals: data.username, mode: "insensitive" },
        deletedAt: null,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        isDefaultPassword: true,
        mustChangePassword: true,
        enrollments: {
          select: {
            classId: true,
            approvalStatus: true,
            class: { select: { code: true, name: true } },
          },
        },
      },
    });

    if (existingByUsername) {
      const existingEmailNorm = (existingByUsername.email || "")
        .trim()
        .toLowerCase();
      const submittedEmailNorm = data.email.trim().toLowerCase();

      if (existingEmailNorm && existingEmailNorm === submittedEmailNorm) {
        // Nếu sinh viên đăng ký lại có nhập SĐT Zalo mới hợp lệ thì cập nhật; bỏ trống thì giữ nguyên số cũ
        let phoneUpdated = false;
        let savedPhone = existingByUsername.phone || null;
        if (
          data.phone &&
          existingByUsername.role === Role.STUDENT &&
          existingByUsername.status !== "LOCKED" &&
          data.phone !== (existingByUsername.phone || "").trim()
        ) {
          await prisma.user.update({
            where: { id: existingByUsername.id },
            data: { phone: data.phone },
          });
          phoneUpdated = true;
          savedPhone = data.phone;
          recordAccessLogAsync({
            username: "GOOGLE_FORM_WEBHOOK",
            action: "GOOGLE_FORM_UPDATE_PHONE",
            detail: `Cập nhật SĐT Zalo cho sinh viên ${existingByUsername.username} (${existingByUsername.fullName}): ${data.phone}${
              data.sheetRow ? ` · Dòng Sheet #${data.sheetRow}` : ""
            }`,
            ipAddress: ip,
            xffChain,
          });
        }

        const enrolledClassIds = new Set(
          existingByUsername.enrollments
            .filter((e) => e.approvalStatus === "APPROVED")
            .map((e) => e.classId)
        );
        const missingClasses = classResolution.classes.filter(
          (c) => !enrolledClassIds.has(c.id)
        );
        const addedClassCodes: string[] = [];
        const classAddErrors: string[] = [];

        // LUẬT HIỆN HÀNH: Sinh viên đăng ký qua Google Form hợp lệ (tài khoản đang ACTIVE)
        // được tự động duyệt và vào đúng lớp đã chọn ngay, không bắt chờ duyệt.
        if (
          existingByUsername.role === Role.STUDENT &&
          existingByUsername.status === "ACTIVE" &&
          missingClasses.length > 0
        ) {
          const reqNow = new Date();
          for (const targetCls of missingClasses) {
            try {
              await prisma.$transaction(async (tx) => {
                await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${targetCls.id} FOR UPDATE`;
                const freshCls = await tx.class.findUnique({
                  where: { id: targetCls.id },
                  include: {
                    _count: {
                      select: {
                        enrollments: {
                          where: {
                            approvalStatus: "APPROVED",
                            student: { isTestAccount: false },
                          },
                        },
                      },
                    },
                  },
                });
                if (!freshCls) {
                  throw new Error(
                    `CLASS_NOT_FOUND:Lớp ${targetCls.code} không còn tồn tại.`
                  );
                }
                const alreadyEnrolled = await tx.classEnrollment.findFirst({
                  where: {
                    classId: freshCls.id,
                    studentId: existingByUsername.id,
                  },
                  select: { id: true, approvalStatus: true },
                });
                if (alreadyEnrolled) {
                  if (alreadyEnrolled.approvalStatus !== "APPROVED") {
                    await tx.classEnrollment.update({
                      where: { id: alreadyEnrolled.id },
                      data: {
                        approvalStatus: "APPROVED",
                        approvedAt: reqNow,
                        approvedById: null,
                        requestSource: "GOOGLE_FORM",
                        rejectedAt: null,
                        rejectedById: null,
                        rejectionReason: null,
                      },
                    });
                    addedClassCodes.push(freshCls.code);
                  }
                  return;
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
                    studentId: existingByUsername.id,
                    batchId: null,
                    expiresAt: null,
                    approvalStatus: "APPROVED",
                    approvedAt: reqNow,
                    approvedById: null,
                    requestSource: "GOOGLE_FORM",
                    requestedAt: reqNow,
                    requestName: data.fullName,
                    requestEmail: data.email,
                    requestPhone: data.phone,
                    requestMajor: data.major,
                  },
                });
                addedClassCodes.push(freshCls.code);
              });
            } catch (addErr) {
              const rawMsg =
                addErr instanceof Error ? addErr.message : "Không thêm được lớp.";
              classAddErrors.push(rawMsg.replace(/^CLASS_(CAPACITY|NOT_FOUND):/, ""));
            }
          }

          if (addedClassCodes.length > 0) {
            revalidateCacheTagsNow(
              CACHE_TAGS.classes,
              CACHE_TAGS.studentStatusCounts
            );
          }
        }

        if (existingByUsername.status === "REJECTED") {
          const rejectReviewMsg = `Tài khoản ${existingByUsername.username} đã bị từ chối duyệt trước đó. Cần Admin kiểm tra trực tiếp.`;
          const rejectSheetStatus =
            "Cần Admin kiểm tra (tài khoản đã bị từ chối trước đó)";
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
            sheetStatus: rejectSheetStatus,
            reason: rejectReviewMsg,
            createdUserId: existingByUsername.id,
            ipAddress: ip,
          });
          return NextResponse.json(
            {
              ok: false,
              status: "NEEDS_ADMIN_REVIEW",
              sheetStatus: rejectSheetStatus,
              message: rejectReviewMsg,
              username: existingByUsername.username,
            },
            { status: 409 }
          );
        }

        if (existingByUsername.status === "PENDING") {
          const pendingMsg = `Tài khoản ${existingByUsername.username} đang chờ Admin duyệt từ trước (chưa tự đổi mật khẩu hoặc mở lớp tự động).`;
          const pendingSheetStatus =
            "Chờ Admin duyệt (tài khoản đang chờ duyệt trước đó)";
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
            createdUserId: existingByUsername.id,
            ipAddress: ip,
          });
          return NextResponse.json(
            {
              ok: true,
              status: "PENDING_ADMIN",
              sheetStatus: pendingSheetStatus,
              message: pendingMsg,
              username: existingByUsername.username,
              emailSent: false,
            },
            { status: 202 }
          );
        }

        const currentClassLabels = [
          ...existingByUsername.enrollments.map(
            (e) => `${e.class.code} — ${e.class.name}`
          ),
          ...missingClasses
            .filter(
              (c) =>
                addedClassCodes.includes(c.code) &&
                !existingByUsername.enrollments.some((e) => e.classId === c.id)
            )
            .map((c) => `${c.code} — ${c.name}`),
        ];

        const [sentEmailLog, sentSubmissionLog] = await Promise.all([
          prisma.emailNotificationLog.findFirst({
            where: {
              userId: existingByUsername.id,
              status: "SENT",
              eventType: {
                in: [
                  "ADMIN_ACCOUNT_CREATED",
                  "GOOGLE_FORM_RESEND_CREDENTIALS",
                  "GOOGLE_FORM_RECOVERY_402",
                ],
              },
            },
            select: { id: true },
          }),
          prisma.googleFormSubmissionLog.findFirst({
            where: {
              OR: [
                { createdUserId: existingByUsername.id },
                { username: existingByUsername.username },
              ],
              outcome: "CREATED",
              emailSent: true,
            },
            select: { id: true },
          }),
        ]);

        const alreadyReceivedEmail = Boolean(sentEmailLog || sentSubmissionLog);
        const alreadyChangedPassword =
          !existingByUsername.isDefaultPassword ||
          !existingByUsername.mustChangePassword;

        if (
          retryMode &&
          existingByUsername.role === Role.STUDENT &&
          existingByUsername.status === "ACTIVE" &&
          !alreadyReceivedEmail &&
          !alreadyChangedPassword
        ) {
          const emailPacing = await checkGlobalEmailBurstPacing({
            maxPerMinute: getGmailSafeLimits().perMinuteLimit,
          });
          if (!emailPacing.allowed) {
            const queuedStatus = "Đã tạo (chờ xếp hàng gửi Gmail)";
            const queuedMsg =
              "Tài khoản đã tồn tại nhưng đang tạm xếp hàng gửi đều qua Gmail để tránh dồn thư.";
            await recordSubmissionLog({
              idempotencyKey: data.idempotencyKey,
              sheetRow: data.sheetRow,
              submittedAt: data.submittedAt,
              username: existingByUsername.username,
              fullName: existingByUsername.fullName,
              email: data.email,
              major: data.major,
              classesRaw: data.rawClassesText,
              outcome: "CREATED",
              sheetStatus: queuedStatus,
              reason: queuedMsg,
              emailSent: false,
              createdUserId: existingByUsername.id,
              ipAddress: ip,
            });
            return NextResponse.json(
              {
                ok: true,
                status: "CREATED",
                sheetStatus: queuedStatus,
                message: queuedMsg,
                username: existingByUsername.username,
                emailSent: false,
                emailStatus: "QUEUED",
                addedClasses: addedClassCodes,
              },
              { status: 202 }
            );
          }

          const freshTempPassword = generateRandomTempPassword(10);
          const delivery = await sendGoogleFormRecoveryAccountEmail({
            userId: existingByUsername.id,
            toEmail: data.email,
            fullName: existingByUsername.fullName,
            username: existingByUsername.username,
            tempPassword: freshTempPassword,
            classLabels: currentClassLabels,
          });

          if (!delivery.ok) {
            if (delivery.status === "IN_PROGRESS") {
              return NextResponse.json(
                {
                  ok: true,
                  status: "IN_PROGRESS",
                  sheetStatus: "Đang gửi Gmail (vui lòng không bấm lặp)",
                  message:
                    "Thư thông tin tài khoản đang được gửi, hệ thống chặn gửi trùng.",
                  username: existingByUsername.username,
                },
                { status: 202 }
              );
            }
            if (delivery.isQuotaExceeded) {
              const quotaStatus = "Đã tạo (chờ hạn mức Gmail)";
              await recordSubmissionLog({
                idempotencyKey: data.idempotencyKey,
                sheetRow: data.sheetRow,
                submittedAt: data.submittedAt,
                username: existingByUsername.username,
                fullName: existingByUsername.fullName,
                email: data.email,
                major: data.major,
                classesRaw: data.rawClassesText,
                outcome: "CREATED",
                sheetStatus: quotaStatus,
                reason: delivery.error || "Gmail chạm giới hạn gửi trong ngày.",
                emailSent: false,
                createdUserId: existingByUsername.id,
                ipAddress: ip,
              });
              return NextResponse.json(
                {
                  ok: false,
                  status: "QUOTA_EXCEEDED",
                  sheetStatus: quotaStatus,
                  message:
                    delivery.error || "Gmail chạm giới hạn gửi trong ngày.",
                  username: existingByUsername.username,
                  addedClasses: addedClassCodes,
                },
                { status: 429 }
              );
            }

            const friendlyErr = formatGoogleFormErrorVi(
              delivery.error,
              delivery.status
            );
            const failStatus = `Đã tạo (chưa gửi được Gmail: ${friendlyErr})`;
            await recordSubmissionLog({
              idempotencyKey: data.idempotencyKey,
              sheetRow: data.sheetRow,
              submittedAt: data.submittedAt,
              username: existingByUsername.username,
              fullName: existingByUsername.fullName,
              email: data.email,
              major: data.major,
              classesRaw: data.rawClassesText,
              outcome: "CREATED",
              sheetStatus: failStatus,
              reason: friendlyErr,
              emailSent: false,
              createdUserId: existingByUsername.id,
              ipAddress: ip,
            });
            return NextResponse.json(
              {
                ok: false,
                status: "RETRY_WAIT_TEMP",
                sheetStatus: failStatus,
                message: friendlyErr,
                username: existingByUsername.username,
                addedClasses: addedClassCodes,
              },
              { status: 500 }
            );
          }

          if (!delivery.skippedDuplicate) {
            const newPasswordHash = await hashPassword(freshTempPassword);
            await prisma.user.update({
              where: { id: existingByUsername.id },
              data: {
                passwordHash: newPasswordHash,
                isDefaultPassword: true,
                mustChangePassword: true,
                tokenVersion: { increment: 1 },
              },
            });
          }

          const recoveredStatus =
            addedClassCodes.length > 0 && phoneUpdated
              ? "Đã tạo lại - đã gửi Gmail (đã bổ sung lớp & cập nhật SĐT Zalo)"
              : addedClassCodes.length > 0
              ? "Đã tạo lại - đã gửi Gmail (đã bổ sung lớp)"
              : phoneUpdated
              ? "Đã tạo lại - đã gửi Gmail (đã cập nhật SĐT Zalo)"
              : "Đã tạo lại - đã gửi Gmail";
          const recoveredMsg = delivery.skippedDuplicate
            ? `Tài khoản ${existingByUsername.username} đã được gửi email trước đó, không gửi trùng${
                phoneUpdated ? ", đã cập nhật SĐT Zalo mới" : ""
              }.`
            : `Tài khoản ${existingByUsername.username} đã tồn tại nhưng chưa nhận mật khẩu; đã cấp mật khẩu tạm mới${
                addedClassCodes.length > 0
                  ? `, bổ sung lớp ${addedClassCodes.join(", ")}`
                  : ""
              }${phoneUpdated ? ", cập nhật SĐT Zalo mới" : ""} và gửi Gmail thành công.`;

          const duplicateRecoveredStatus =
            addedClassCodes.length > 0 && phoneUpdated
              ? "Đã tồn tại - đã bổ sung lớp & cập nhật SĐT Zalo"
              : addedClassCodes.length > 0
              ? "Đã tồn tại - đã bổ sung lớp"
              : phoneUpdated
              ? "Đã tồn tại - đã cập nhật SĐT Zalo"
              : "Đã tồn tại - không gửi lại mật khẩu";

          await recordSubmissionLog({
            idempotencyKey: data.idempotencyKey,
            sheetRow: data.sheetRow,
            submittedAt: data.submittedAt,
            username: existingByUsername.username,
            fullName: existingByUsername.fullName,
            email: data.email,
            major: data.major,
            classesRaw: data.rawClassesText,
            outcome: "CREATED",
            sheetStatus: delivery.skippedDuplicate
              ? duplicateRecoveredStatus
              : recoveredStatus,
            reason: recoveredMsg,
            emailSent: true,
            createdUserId: existingByUsername.id,
            ipAddress: ip,
          });

          recordAccessLogAsync({
            username: "GOOGLE_FORM_WEBHOOK",
            action: "GOOGLE_FORM_RECOVERY_SEND_CREDENTIALS",
            detail: `${recoveredMsg}${data.sheetRow ? ` · Dòng Sheet #${data.sheetRow}` : ""}`,
            ipAddress: ip,
            xffChain,
          });

          return NextResponse.json(
            {
              ok: true,
              status: delivery.skippedDuplicate ? "EXISTS" : "RECOVERED_SENT",
              sheetStatus: delivery.skippedDuplicate
                ? duplicateRecoveredStatus
                : recoveredStatus,
              message: recoveredMsg,
              username: existingByUsername.username,
              phone: savedPhone,
              phoneUpdated,
              emailSent: true,
              addedClasses: addedClassCodes,
            },
            { status: 200 }
          );
        }

        const existsSheetStatus =
          addedClassCodes.length > 0 && phoneUpdated
            ? "Đã tồn tại - đã bổ sung lớp & cập nhật SĐT Zalo"
            : addedClassCodes.length > 0
            ? "Đã tồn tại - đã bổ sung lớp"
            : phoneUpdated
            ? "Đã tồn tại - đã cập nhật SĐT Zalo"
            : recoveryMode || retryMode
            ? "Đã tồn tại - không gửi lại mật khẩu"
            : "Đã tồn tại";

        const existsParts = [
          `Tài khoản với MSV "${existingByUsername.username}" đã tồn tại (${existingByUsername.fullName})`,
        ];
        if (addedClassCodes.length > 0) {
          existsParts.push(`đã duyệt bổ sung lớp: ${addedClassCodes.join(", ")}`);
        }
        if (phoneUpdated) {
          existsParts.push(`đã cập nhật SĐT Zalo mới`);
        }
        if (classAddErrors.length > 0) {
          existsParts.push(`chưa thêm được lớp: ${classAddErrors.join("; ")}`);
        }
        existsParts.push(
          alreadyChangedPassword
            ? "sinh viên đã đăng nhập/đổi mật khẩu nên không đổi mật khẩu và không gửi lại"
            : alreadyReceivedEmail
            ? "email mật khẩu đã gửi trước đó nên không gửi lại"
            : "không tạo lại và không gửi lại mật khẩu"
        );
        const msg = `${existsParts.join(", ")}.`;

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
          sheetStatus: existsSheetStatus,
          reason: msg,
          emailSent: alreadyReceivedEmail,
          createdUserId: existingByUsername.id,
          ipAddress: ip,
        });

        if (addedClassCodes.length > 0) {
          const sortedAddedKey = [...addedClassCodes].sort().join(",");
          await Promise.all([
            notifyAllAdmins({
              type: "ADMIN_GOOGLE_FORM_ADD_CLASS",
              title: `Form tự thêm lớp: ${existingByUsername.fullName} (${existingByUsername.username})`,
              message: `Sinh viên đã có tài khoản tự động được duyệt vào thêm lớp ${addedClassCodes.join(", ")} qua Google Form (giữ nguyên mật khẩu cũ, không gửi Gmail).`,
              actionUrl: `/admin/users?q=${encodeURIComponent(existingByUsername.username)}&highlightUser=${encodeURIComponent(existingByUsername.username)}`,
              refId: `gform_add_class:${existingByUsername.id}:${sortedAddedKey}`,
            }),
            createDedupedUserNotifications([
              {
                userId: existingByUsername.id,
                type: "CLASS_ENROLLED",
                title: `Đã vào thêm lớp ${addedClassCodes.join(", ")}`,
                message: `Đăng ký qua Google Form của bạn đã được tự động duyệt vào lớp ${addedClassCodes.join(", ")}. Mật khẩu cũ giữ nguyên.`,
                actionUrl: "/student/classes",
                refId: `gform_student_add_class:${existingByUsername.id}:${sortedAddedKey}`,
              },
            ]),
          ]);
          recordAccessLogAsync({
            username: "GOOGLE_FORM_WEBHOOK",
            action: "GOOGLE_FORM_EXISTING_ADD_CLASS",
            detail: `Tự duyệt thêm lớp ${addedClassCodes.join(", ")} cho tài khoản đã có ${existingByUsername.username} (${existingByUsername.fullName}) — giữ nguyên mật khẩu cũ, không gửi Gmail`,
            ipAddress: ip,
            xffChain,
          });
        }

        return NextResponse.json(
          {
            ok: true,
            status: "EXISTS",
            sheetStatus: existsSheetStatus,
            message: msg,
            username: existingByUsername.username,
            phone: savedPhone,
            phoneUpdated,
            addedClasses: addedClassCodes,
            emailSent: alreadyReceivedEmail,
          },
          { status: addedClassCodes.length > 0 ? 200 : 409 }
        );
      }

      const reviewReason = existingEmailNorm
        ? `MSV "${existingByUsername.username}" đã có tài khoản gắn Gmail khác (${existingByUsername.email}). Không đổi Gmail và không gửi lại mật khẩu.`
        : `MSV "${existingByUsername.username}" đã có tài khoản trên hệ thống nhưng chưa gắn Gmail. Cần Admin kiểm tra trực tiếp.`;
      const reviewSheetStatus = "Cần Admin kiểm tra (MSV đã có tài khoản với Gmail khác)";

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

      await notifyAllAdmins({
        type: "ADMIN_GOOGLE_FORM_REVIEW",
        title: `Form cần kiểm tra: ${existingByUsername.username}`,
        message: reviewReason,
        actionUrl: `/admin/users?q=${encodeURIComponent(existingByUsername.username)}&highlightUser=${encodeURIComponent(existingByUsername.username)}`,
        refId: `gform_review:${existingByUsername.id}`,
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
        deletedAt: null,
        NOT: { username: { equals: data.username, mode: "insensitive" } },
      },
    });

    const exceedsEmailLimit = distinctAccountsWithSameEmail >= 2;
    const resolvedClasses = classResolution.classes;
    const tempPassword = generateRandomTempPassword(10);
    const passwordHash = await hashPassword(tempPassword);
    const reqNow = new Date();

    let createdUserId = "";
    const assignedClassLabels: string[] = [];

    // LUẬT HIỆN HÀNH: Đăng ký Google Form hợp lệ -> TỰ ĐỘNG DUYỆT tài khoản & vào đúng lớp ngay, gửi Gmail mật khẩu tạm.
    // Chỉ giữ PENDING khi có bất thường thực sự (vd: >2 MSSV cùng dùng 1 Gmail).
    try {
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            fullName: data.fullName,
            username: data.username,
            email: data.email,
            phone: data.phone,
            major: data.major,
            passwordHash,
            role: Role.STUDENT,
            status: exceedsEmailLimit ? "PENDING" : "ACTIVE",
            registrationSource: "GOOGLE_FORM",
            approvedAt: exceedsEmailLimit ? null : reqNow,
            approvedById: null,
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
                    where: {
                      approvalStatus: "APPROVED",
                      student: { isTestAccount: false },
                    },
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
              approvalStatus: exceedsEmailLimit ? "PENDING" : "APPROVED",
              approvedAt: exceedsEmailLimit ? null : reqNow,
              approvedById: null,
              requestSource: "GOOGLE_FORM",
              requestedAt: reqNow,
              requestName: data.fullName,
              requestEmail: data.email,
              requestPhone: data.phone,
              requestMajor: data.major,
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
            : "Cần Admin kiểm tra (MSV đã có tài khoản với Gmail khác)";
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
              message: `Tài khoản với MSV "${racedUser.username}" đã tồn tại, không tạo lại.`,
              username: racedUser.username,
            },
            { status: 409 }
          );
        }
      }

      throw txErr;
    }

    // Sinh viên mới tạo chưa có điểm/lượt thi nên không cần xóa cache 30 phút của Bảng Phong Thần, Trang chủ & Đăng ký
    revalidateCacheTagsNow(
      CACHE_TAGS.classes,
      CACHE_TAGS.studentStatusCounts
    );

    const classCodes = resolvedClasses.map((c) => c.code);
    const sheetRowNote = data.sheetRow ? ` · Dòng Sheet #${data.sheetRow}` : "";

    if (exceedsEmailLimit) {
      const pendingSheetStatus =
        "Chờ Admin duyệt (Gmail đã dùng cho quá 2 MSV)";
      const pendingMsg = `Gmail ${data.email} đã gắn với ${distinctAccountsWithSameEmail} MSV trước đó. Tài khoản ${data.username} đã được đưa về hàng Chờ duyệt để Admin kiểm tra và KHÔNG tự gửi mật khẩu.`;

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
            phone: data.phone,
            major: data.major,
            classes: classCodes,
          },
          emailSent: false,
        },
        { status: 202 }
      );
    }

    let emailDelivered = false;
    let emailStatus = "SENT";
    let emailErrorText: string | undefined;
    let isQuotaExceeded = false;
    let isQueuedForPacing = false;

    const emailPacing = await checkGlobalEmailBurstPacing({
      maxPerMinute: getGmailSafeLimits().perMinuteLimit,
    });
    if (!emailPacing.allowed) {
      isQueuedForPacing = true;
      emailStatus = "QUEUED";
      emailErrorText =
        "Chờ xếp hàng gửi đều qua Gmail để tránh dồn thư khi nhiều đăng ký cùng lúc.";
      await prisma.emailNotificationLog
        .upsert({
          where: { dedupKey: `admin_user_created:${createdUserId}` },
          create: {
            dedupKey: `admin_user_created:${createdUserId}`,
            eventType: "ADMIN_ACCOUNT_CREATED",
            userId: createdUserId,
            toEmail: data.email,
            subject: "Thông tin tài khoản Learn on FBU của bạn",
            status: "SKIPPED",
            errorDetail: emailErrorText,
          },
          update: {
            toEmail: data.email,
            status: "SKIPPED",
            errorDetail: emailErrorText,
          },
        })
        .catch(() => null);
    } else if (recoveryMode) {
      const recoveryRes = await sendGoogleFormRecoveryAccountEmail({
        userId: createdUserId,
        toEmail: data.email,
        fullName: data.fullName,
        username: data.username,
        tempPassword,
        classLabels: assignedClassLabels,
      });
      emailDelivered = recoveryRes.ok;
      emailStatus = recoveryRes.status;
      emailErrorText = recoveryRes.error;
      isQuotaExceeded =
        recoveryRes.isQuotaExceeded ||
        recoveryRes.status === "QUOTA_EXCEEDED" ||
        isGmailQuotaExceededError(recoveryRes.error);
    } else {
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
      emailDelivered = emailRes.delivered;
      emailStatus = emailRes.status;
      emailErrorText = emailRes.error;
      isQuotaExceeded =
        emailRes.isQuotaExceeded ||
        emailRes.status === "QUOTA_EXCEEDED" ||
        isGmailQuotaExceededError(emailRes.error);
    }

    const isPermanentEmailFailure = emailStatus === "PERMANENT_FAILURE";
    const friendlyEmailError = emailDelivered
      ? null
      : isPermanentEmailFailure
      ? `Gmail sai hoặc chưa tồn tại (lỗi vĩnh viễn) — đã dừng gửi vào ${data.email}.`
      : formatGoogleFormErrorVi(emailErrorText, emailStatus);
    const sheetStatus = emailDelivered
      ? recoveryMode
        ? "Đã tạo lại - đã gửi Gmail"
        : "Đã tạo"
      : isPermanentEmailFailure
      ? "Lỗi vĩnh viễn Gmail: Địa chỉ sai/chưa tồn tại (dừng gửi — cần sửa Gmail)"
      : isQueuedForPacing
      ? "Đã tạo (chờ xếp hàng gửi Gmail)"
      : isQuotaExceeded
      ? "Đã tạo (chờ hạn mức Gmail)"
      : `Đã tạo (chưa gửi được Gmail: ${friendlyEmailError || emailStatus})`;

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
      reason: emailDelivered
        ? recoveryMode
          ? "Tạo lại tài khoản và gửi Gmail xin lỗi thành công"
          : "Tự động duyệt, xếp vào lớp và gửi mật khẩu tạm qua Gmail thành công"
        : friendlyEmailError || emailErrorText || emailStatus,
      emailSent: emailDelivered,
      createdUserId,
      ipAddress: ip,
    });

    recordAccessLogAsync({
      username: "GOOGLE_FORM_WEBHOOK",
      action: recoveryMode
        ? "GOOGLE_FORM_RECOVERY_CREATE_USER"
        : "GOOGLE_FORM_AUTO_CREATE_USER",
      detail: `${recoveryMode ? "Khôi phục HTTP 402 & " : ""}Tự động duyệt & tạo TK sinh viên ${data.fullName} (${data.username}) · Lớp: ${classCodes.join(", ")} · Gmail: ${data.email} (${emailDelivered ? "Đã gửi mật khẩu tạm" : `Lỗi gửi mail: ${emailStatus}`})${sheetRowNote}`,
      ipAddress: ip,
      xffChain,
    });

    if (!emailDelivered && isQuotaExceeded) {
      return NextResponse.json(
        {
          ok: false,
          status: "QUOTA_EXCEEDED",
          sheetStatus,
          message: `Đã tạo tài khoản ${data.username} vào lớp ${classCodes.join(", ")}, nhưng Gmail chạm giới hạn gửi trong ngày.`,
          account: {
            userId: createdUserId,
            username: data.username,
            fullName: data.fullName,
            email: data.email,
            phone: data.phone,
            major: data.major,
            classes: classCodes,
          },
          emailSent: false,
          emailStatus,
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        status: "CREATED",
        sheetStatus,
        message: emailDelivered
          ? `Đã tạo tài khoản ${data.username}, duyệt vào lớp ${classCodes.join(", ")} và gửi mật khẩu tạm tới ${data.email}.`
          : `Đã tạo tài khoản ${data.username}, duyệt vào lớp ${classCodes.join(", ")}, nhưng chưa gửi được Gmail (${emailErrorText || emailStatus}).`,
        account: {
          userId: createdUserId,
          username: data.username,
          fullName: data.fullName,
          email: data.email,
          phone: data.phone,
          major: data.major,
          classes: classCodes,
        },
        emailSent: emailDelivered,
        emailStatus,
        ...(isPermanentEmailFailure ? { permanentEmailError: true } : {}),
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
