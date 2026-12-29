import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser, setSessionCookie } from "@/lib/auth/session";
import {
  generateRandomTempPassword,
  generateShareCode,
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_REGEX,
  verifyPassword,
} from "@/lib/auth/password";
import {
  getActiveSaleBatch,
  PLACEHOLDER_BUYER_NAME,
  upsertStudentClassEnrollmentTx,
} from "@/lib/batch-access";
import {
  extractEmailFromContact,
  sendAccountApprovedEmail,
  sendOrderConfirmedEmail,
} from "@/lib/email";
import { formatBuyerContact, parseBuyerContact } from "@/lib/class-materials";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";
import {
  extractClientIp,
  recordAccessLog,
  recordAccessLogAsync,
} from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

// Hash giả hợp lệ để cân bằng thời gian kiểm tra mật khẩu khi tài khoản không tồn tại
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu2cJvF9JYf7aP3u76R7R7Q5O9E3jJ8Ke";

const claimAccountSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("CUSTOM"),
    orderCode: z.string().trim().min(1),
    statusToken: z.string().trim().min(1),
    buyerName: z
      .string()
      .trim()
      .min(2, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự).")
      .max(100, "Họ và tên tối đa 100 ký tự."),
    buyerContact: z
      .string()
      .trim()
      .min(4, "Vui lòng nhập Email Gmail hoặc SĐT Zalo nhận thông tin.")
      .max(180, "Thông tin liên hệ tối đa 180 ký tự."),
    customFlow: z.enum(["NEW", "EXISTING"]).optional(),
    username: z
      .string()
      .trim()
      .min(3, "MSV phải có ít nhất 3 ký tự.")
      .max(30, "MSV tối đa 30 ký tự.")
      .regex(
        /^[A-Za-z0-9_-]+$/,
        "MSV chỉ được chứa chữ không dấu, số, dấu - hoặc _."
      ),
    password: z
      .string()
      .min(1, "Vui lòng nhập mật khẩu.")
      .max(100, "Mật khẩu tối đa 100 ký tự."),
    confirmPassword: z.string().optional().default(""),
    turnstileToken: z.string().optional().nullable(),
  }),
  z.object({
    mode: z.literal("RANDOM"),
    orderCode: z.string().trim().min(1),
    statusToken: z.string().trim().min(1),
    buyerName: z
      .string()
      .trim()
      .min(2, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự).")
      .max(100, "Họ và tên tối đa 100 ký tự."),
    buyerContact: z
      .string()
      .trim()
      .min(4, "Vui lòng nhập Email Gmail hoặc SĐT Zalo nhận thông tin.")
      .max(180, "Thông tin liên hệ tối đa 180 ký tự."),
  }),
]);

class ClaimError extends Error {
  constructor(
    public status: number,
    message: string,
    public loginFailedLog?: {
      userId?: string | null;
      username: string;
      detail: string;
    }
  ) {
    super(message);
  }
}

export async function POST(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const burst = await consumeDistributedRateLimit({
    key: `order_claim_account:${clientIp}`,
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn thao tác quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = claimAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thông tin tài khoản không hợp lệ." },
      { status: 400 }
    );
  }

  if (
    parsed.data.mode === "CUSTOM" &&
    parsed.data.customFlow !== "EXISTING" &&
    parsed.data.confirmPassword !== parsed.data.password
  ) {
    return NextResponse.json(
      { error: "Mật khẩu và mật khẩu xác nhận phải giống nhau." },
      { status: 400 }
    );
  }

  const orderCode = parsed.data.orderCode.trim().toUpperCase();
  if (!verifyOrderStatusToken(orderCode, parsed.data.statusToken)) {
    return NextResponse.json(
      { error: "Phiên xác nhận đơn hàng không hợp lệ hoặc đã hết hạn." },
      { status: 403 }
    );
  }

  const toeicCheck = await prisma.classMaterialOrder.findUnique({
    where: { orderCode },
    select: { toeicOrder: { select: { id: true } } },
  });
  if (toeicCheck?.toeicOrder) {
    return NextResponse.json(
      {
        error:
          "Đơn lớp TOEIC tự động xử lý tài khoản sau khi SePay xác nhận đúng 30.000đ. Vui lòng kiểm tra trạng thái tại /tra-cuu-don.",
      },
      { status: 400 }
    );
  }

  if (parsed.data.mode === "CUSTOM") {
    const turnstile = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: clientIp,
    });
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || "Xác minh bảo mật thất bại." },
        { status: 400 }
      );
    }

    const wantedUsernamePreCheck = normalizeUsername(parsed.data.username);
    const [pairBurst, windowFailures] = await Promise.all([
      consumeDistributedRateLimit({
        key: `claim_existing_pair:${clientIp}:${wantedUsernamePreCheck}`,
        maxRequests: 10,
        windowMs: 60_000,
      }),
      (() => {
        const windowStart = new Date(Date.now() - 10 * 60 * 1000);
        return Promise.all([
          prisma.accessLog.count({
            where: {
              action: "LOGIN_FAILED",
              username: wantedUsernamePreCheck,
              createdAt: { gte: windowStart },
            },
          }),
          clientIp && clientIp !== "unknown"
            ? prisma.accessLog.count({
                where: {
                  action: "LOGIN_FAILED",
                  ipAddress: clientIp,
                  createdAt: { gte: windowStart },
                },
              })
            : Promise.resolve(0),
        ]);
      })(),
    ]);
    if (!pairBurst.allowed) {
      return burstRateLimitResponse(
        "Bạn thử gắn tài khoản quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
        pairBurst.retryAfterSeconds
      );
    }
    const [recentUserFails, recentIpFails] = windowFailures;
    if (recentUserFails >= 15 || recentIpFails >= 30) {
      return NextResponse.json(
        {
          error:
            recentIpFails >= 30
              ? "Địa chỉ mạng tạm bị giới hạn do nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 10 phút."
              : "Tài khoản tạm bị giới hạn do nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 10 phút.",
        },
        { status: 429 }
      );
    }
  }

  const sessionUser = await getCurrentUser().catch(() => null);
  const cleanFullName = normalizeVietnameseFullName(parsed.data.buyerName);
  const cleanContact = parsed.data.buyerContact.trim();
  const contactEmail = extractEmailFromContact(cleanContact);
  const now = new Date();

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        const order = await tx.classMaterialOrder.findUnique({
          where: { orderCode },
          include: {
            class: { select: { id: true, code: true, name: true } },
            extraClass: { select: { id: true, code: true, name: true } },
            batch: true,
          },
        });

        if (!order) {
          throw new ClaimError(404, "Không tìm thấy đơn hàng.");
        }
        if (order.status === "CANCELLED") {
          throw new ClaimError(409, "Đơn hàng này đã bị hủy.");
        }
        if (order.status !== "CONFIRMED") {
          throw new ClaimError(
            403,
            "Đơn hàng chưa được xác nhận thanh toán. Vui lòng hoàn tất chuyển khoản trước."
          );
        }
        if (order.approvalStatus !== "APPROVED") {
          throw new ClaimError(
            403,
            order.approvalStatus === "REJECTED"
              ? "Yêu cầu mở lớp cho đơn này chưa được duyệt. Đơn thanh toán vẫn được giữ nguyên — vui lòng liên hệ CSKH/Zalo 0356458178 để được hỗ trợ hoàn hoặc đổi lớp."
              : "Đơn hàng đã ghi nhận thanh toán nhưng đang chờ Admin hoặc giảng viên phụ trách duyệt mở lớp. Vui lòng chờ thông báo qua Gmail hoặc liên hệ CSKH/Zalo 0356458178."
          );
        }

        if (order.userId) {
          if (sessionUser && sessionUser.id === order.userId) {
            return {
              alreadyLinked: true,
              user: {
                id: sessionUser.id,
                username: sessionUser.username,
                fullName: sessionUser.fullName,
                email: sessionUser.email,
                mustChangePassword: sessionUser.mustChangePassword,
                tokenVersion: 0,
              },
              tempPassword: null as string | null,
              enrolledClassCodes: [order.class.code],
              expiresAt: order.batch?.endsAt ?? null,
              skipSessionCookie: true,
            };
          }
          throw new ClaimError(
            409,
            "Đơn hàng này đã được gắn tài khoản trước đó. Vui lòng đăng nhập bằng tài khoản bạn đã tạo."
          );
        }

        const existingContactParsed = parseBuyerContact(order.buyerContact);
        const submittedContactParsed = parseBuyerContact(cleanContact);
        const resolvedOrderEmail =
          submittedContactParsed.email ||
          contactEmail ||
          existingContactParsed.email ||
          extractEmailFromContact(order.buyerContact);
        const resolvedOrderPhone =
          submittedContactParsed.phone || existingContactParsed.phone;
        const resolvedStoredContact =
          formatBuyerContact({
            phone: resolvedOrderPhone,
            email: resolvedOrderEmail,
          }) || cleanContact;

        const activeBatch =
          order.batch && order.batch.endsAt > now
            ? order.batch
            : await getActiveSaleBatch(tx);
        const batchExpiresAt = activeBatch.endsAt;

        let targetUser: {
          id: string;
          username: string;
          fullName: string;
          email: string | null;
          mustChangePassword: boolean;
          tokenVersion: number;
        };
        let issuedTempPassword: string | null = null;

        if (parsed.data.mode === "RANDOM") {
          let randomUsername = "";
          for (let attempt = 0; attempt < 8; attempt++) {
            const candidate = `FBU${generateShareCode(6)}`;
            const dup = await tx.user.findUnique({
              where: { username: candidate },
              select: { id: true },
            });
            if (!dup) {
              randomUsername = candidate;
              break;
            }
          }
          if (!randomUsername) {
            throw new ClaimError(
              500,
              "Không thể sinh tên đăng nhập ngẫu nhiên lúc này. Vui lòng thử lại."
            );
          }

          issuedTempPassword = generateRandomTempPassword(10);
          const passwordHash = await hashPassword(issuedTempPassword);
          targetUser = await tx.user.create({
            data: {
              fullName: cleanFullName,
              username: randomUsername,
              email: resolvedOrderEmail,
              phone: resolvedOrderPhone,
              passwordHash,
              role: "STUDENT",
              status: "ACTIVE",
              approvedAt: now,
              isDefaultPassword: true,
              mustChangePassword: true,
              mustCompleteProfile: !resolvedOrderEmail || !resolvedOrderPhone,
            },
            select: {
              id: true,
              username: true,
              fullName: true,
              email: true,
              mustChangePassword: true,
              tokenVersion: true,
            },
          });
        } else {
          const wantedUsername = normalizeUsername(parsed.data.username);
          const existingUser = await tx.user.findUnique({
            where: { username: wantedUsername },
            select: {
              id: true,
              username: true,
              fullName: true,
              email: true,
              role: true,
              status: true,
              passwordHash: true,
              mustChangePassword: true,
              tokenVersion: true,
            },
          });

          if (existingUser) {
            if (existingUser.role !== "STUDENT" || existingUser.status === "LOCKED") {
              await verifyPassword(parsed.data.password, DUMMY_BCRYPT_HASH);
              throw new ClaimError(
                401,
                "Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản không khả dụng.",
                {
                  userId: existingUser.id,
                  username: existingUser.username,
                  detail: `Gắn đơn ${orderCode} thất bại (vai trò/trạng thái không hợp lệ)`,
                }
              );
            }
            const okPass = await verifyPassword(
              parsed.data.password,
              existingUser.passwordHash
            );
            if (!okPass) {
              throw new ClaimError(
                401,
                "Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản không khả dụng.",
                {
                  userId: existingUser.id,
                  username: existingUser.username,
                  detail: `Sai mật khẩu khi gắn đơn ${orderCode}`,
                }
              );
            }
            targetUser = await tx.user.update({
              where: { id: existingUser.id },
              data: {
                ...(existingUser.status === "PENDING"
                  ? { status: "ACTIVE", approvedAt: now }
                  : {}),
                ...(!existingUser.email && resolvedOrderEmail
                  ? { email: resolvedOrderEmail }
                  : {}),
              },
              select: {
                id: true,
                username: true,
                fullName: true,
                email: true,
                mustChangePassword: true,
                tokenVersion: true,
              },
            });
          } else {
            if (parsed.data.customFlow === "EXISTING") {
              await verifyPassword(parsed.data.password, DUMMY_BCRYPT_HASH);
              throw new ClaimError(
                401,
                "Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản không khả dụng.",
                {
                  username: wantedUsername,
                  detail: `Gắn đơn ${orderCode} thất bại (không tìm thấy tài khoản)`,
                }
              );
            }
            if (!STRONG_PASSWORD_REGEX.test(parsed.data.password)) {
              throw new ClaimError(400, STRONG_PASSWORD_MESSAGE);
            }
            const passwordHash = await hashPassword(parsed.data.password);
            targetUser = await tx.user.create({
              data: {
                fullName: cleanFullName,
                username: wantedUsername,
                email: resolvedOrderEmail,
                passwordHash,
                role: "STUDENT",
                status: "ACTIVE",
                approvedAt: now,
                isDefaultPassword: false,
                mustChangePassword: false,
              },
              select: {
                id: true,
                username: true,
                fullName: true,
                email: true,
                mustChangePassword: true,
                tokenVersion: true,
              },
            });
          }
        }

        const resolvedOrderBuyerName =
          cleanFullName && cleanFullName !== PLACEHOLDER_BUYER_NAME
            ? cleanFullName
            : targetUser.fullName;

        const claim = await tx.classMaterialOrder.updateMany({
          where: { id: order.id, userId: null },
          data: {
            userId: targetUser.id,
            studentCode: targetUser.username,
            buyerName: resolvedOrderBuyerName,
            buyerContact: resolvedStoredContact,
            enrolledAt: order.enrolledAt ?? now,
          },
        });
        if (claim.count === 0) {
          throw new ClaimError(
            409,
            "Đơn hàng này vừa được gắn tài khoản xong. Vui lòng tải lại."
          );
        }

        const enrolledClassCodes: string[] = [];
        const existingPrimaryEnr = await tx.classEnrollment.findUnique({
          where: {
            classId_studentId: { classId: order.classId, studentId: targetUser.id },
          },
          select: { id: true },
        });
        const primaryRes = await upsertStudentClassEnrollmentTx(tx, {
          classId: order.classId,
          studentId: targetUser.id,
          batchId: activeBatch.id,
          expiresAt: batchExpiresAt,
          sourceOrderId: order.id,
        });
        enrolledClassCodes.push(primaryRes.classCode);

        let hadAllRequestedClasses = Boolean(existingPrimaryEnr);

        if (
          order.orderType === "BUNDLE_2_MODULES" &&
          order.extraClassId &&
          order.extraClassId !== order.classId
        ) {
          const existingExtraEnr = await tx.classEnrollment.findUnique({
            where: {
              classId_studentId: {
                classId: order.extraClassId,
                studentId: targetUser.id,
              },
            },
            select: { id: true },
          });
          hadAllRequestedClasses = hadAllRequestedClasses && Boolean(existingExtraEnr);
          const extraRes = await upsertStudentClassEnrollmentTx(tx, {
            classId: order.extraClassId,
            studentId: targetUser.id,
            batchId: activeBatch.id,
            expiresAt: batchExpiresAt,
            sourceOrderId: order.id,
          });
          enrolledClassCodes.push(extraRes.classCode);
        }

        return {
          alreadyLinked: false,
          user: targetUser,
          tempPassword: issuedTempPassword,
          enrolledClassCodes,
          hadAllRequestedClasses,
          orderRecord: {
            id: order.id,
            orderCode: order.orderCode,
            orderType: order.orderType,
            amountVnd: order.amountVnd,
            buyerContact: resolvedStoredContact,
          },
          expiresAt: batchExpiresAt,
          skipSessionCookie: false,
        };
      },
      { maxWait: 10000, timeout: 15000 }
    );

    if (!outcome.skipSessionCookie) {
      await setSessionCookie({
        userId: outcome.user.id,
        tokenVersion: outcome.user.tokenVersion,
        role: "STUDENT",
      });
    }

    revalidateCacheTagsNow(
      CACHE_TAGS.classes,
      CACHE_TAGS.studentStatusCounts
    );

    const notifyEmail =
      outcome.user.email ||
      contactEmail ||
      extractEmailFromContact(outcome.orderRecord?.buyerContact);
    if (!outcome.alreadyLinked && outcome.orderRecord && notifyEmail) {
      const classesLabel = outcome.enrolledClassCodes.join(", ");
      if (outcome.tempPassword) {
        // Chỉ gửi 1 email đầy đủ (mã đơn + lớp + tên đăng nhập + mật khẩu tạm) để tránh gửi trùng 2 thư liên tiếp
        await sendAccountApprovedEmail({
          userId: outcome.user.id,
          email: notifyEmail,
          fullName: outcome.user.fullName,
          username: outcome.user.username,
          classNameOrCode: classesLabel,
          orderCode: outcome.orderRecord.orderCode,
          expiresAt: outcome.expiresAt,
          isAutoIssuedTempPassword: true,
          tempPassword: outcome.tempPassword,
        }).catch(() => null);
      } else {
        await sendOrderConfirmedEmail({
          orderId: outcome.orderRecord.id,
          orderCode: outcome.orderRecord.orderCode,
          orderType: outcome.orderRecord.orderType,
          userId: outcome.user.id,
          email: notifyEmail,
          recipientName: outcome.user.fullName,
          username: outcome.user.username,
          classNameOrCode: classesLabel,
          amountVnd: outcome.orderRecord.amountVnd,
          expiresAt: outcome.expiresAt,
        }).catch(() => null);
      }
    }

    recordAccessLogAsync({
      userId: outcome.user.id,
      username: outcome.user.username,
      action: outcome.tempPassword
        ? "ORDER_CLAIM_RANDOM_ACCOUNT"
        : "ORDER_CLAIM_CUSTOM_ACCOUNT",
      detail: `Khách nhận tài khoản ${outcome.user.username} sau thanh toán đơn ${orderCode} — Mở lớp: ${outcome.enrolledClassCodes.join(
        ", "
      )}`,
      ipAddress: clientIp === "unknown" ? null : clientIp,
    });

    const redirectTo = outcome.user.mustChangePassword
      ? "/account/password?force=1"
      : "/student";

    return NextResponse.json({
      ok: true,
      alreadyLinked: outcome.alreadyLinked,
      username: outcome.user.username,
      fullName: outcome.user.fullName,
      tempPassword: outcome.tempPassword,
      mustChangePassword: outcome.user.mustChangePassword,
      enrolledClassCodes: outcome.enrolledClassCodes,
      redirectTo,
      message: outcome.tempPassword
        ? `Đã tạo tài khoản ngẫu nhiên ${outcome.user.username} và mở lớp thành công! Vui lòng lưu mật khẩu tạm bên dưới và đổi mật khẩu mới khi vào học.`
        : outcome.hadAllRequestedClasses
        ? `Đã gắn đơn ${orderCode} vào tài khoản ${outcome.user.username} (đã ở trong lớp ${outcome.enrolledClassCodes.join(
            ", "
          )}) và cập nhật gia hạn hạn đợt thành công!`
        : `Đã gắn đơn ${orderCode} vào tài khoản ${outcome.user.username} và mở quyền học phần ${outcome.enrolledClassCodes.join(
            ", "
          )} thành công!`,
    });
  } catch (err) {
    if (err instanceof ClaimError) {
      if (err.loginFailedLog) {
        await recordAccessLog({
          userId: err.loginFailedLog.userId ?? null,
          username: err.loginFailedLog.username,
          action: "LOGIN_FAILED",
          detail: err.loginFailedLog.detail,
          ipAddress: clientIp === "unknown" ? null : clientIp,
        }).catch(() => null);
      }
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Claim order account error:", err);
    return NextResponse.json(
      { error: "Không thể tạo tài khoản cho đơn hàng này lúc này." },
      { status: 500 }
    );
  }
}
