import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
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
  upsertStudentClassEnrollmentTx,
} from "@/lib/batch-access";
import { extractEmailFromContact, sendAccountApprovedEmail } from "@/lib/email";
import { verifyOrderStatusToken } from "@/lib/payments/vietqr-sepay";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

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
      .max(120, "Thông tin liên hệ tối đa 120 ký tự."),
    username: z
      .string()
      .trim()
      .min(3, "Tên đăng nhập / MSSV phải có ít nhất 3 ký tự.")
      .max(30, "Tên đăng nhập / MSSV tối đa 30 ký tự.")
      .regex(
        /^[A-Za-z0-9_-]+$/,
        "Tên đăng nhập / MSSV chỉ được chứa chữ không dấu, số, dấu - hoặc _."
      ),
    password: z
      .string()
      .min(8, STRONG_PASSWORD_MESSAGE)
      .max(100, "Mật khẩu tối đa 100 ký tự.")
      .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
    confirmPassword: z.string().min(1, "Vui lòng xác nhận mật khẩu."),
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
      .max(120, "Thông tin liên hệ tối đa 120 ký tự."),
  }),
]);

class ClaimError extends Error {
  constructor(
    public status: number,
    message: string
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
    parsed.data.password !== parsed.data.confirmPassword
  ) {
    return NextResponse.json(
      { error: "Mật khẩu xác nhận không khớp." },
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
              email: contactEmail,
              passwordHash,
              role: "STUDENT",
              status: "ACTIVE",
              approvedAt: now,
              isDefaultPassword: true,
              mustChangePassword: true,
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
              throw new ClaimError(
                409,
                "Tên đăng nhập / MSSV này không khả dụng. Vui lòng chọn tên khác."
              );
            }
            const okPass = await verifyPassword(
              parsed.data.password,
              existingUser.passwordHash
            );
            if (!okPass) {
              throw new ClaimError(
                409,
                "Tên đăng nhập / MSSV này đã có tài khoản trước đó. Nếu là tài khoản của bạn, hãy nhập đúng mật khẩu cũ; nếu chưa có tài khoản, hãy chọn tên đăng nhập khác."
              );
            }
            targetUser = await tx.user.update({
              where: { id: existingUser.id },
              data: {
                ...(existingUser.status === "PENDING"
                  ? { status: "ACTIVE", approvedAt: now }
                  : {}),
                ...(!existingUser.email && contactEmail ? { email: contactEmail } : {}),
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
            const passwordHash = await hashPassword(parsed.data.password);
            targetUser = await tx.user.create({
              data: {
                fullName: cleanFullName,
                username: wantedUsername,
                email: contactEmail,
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

        const claim = await tx.classMaterialOrder.updateMany({
          where: { id: order.id, userId: null },
          data: {
            userId: targetUser.id,
            studentCode: targetUser.username,
            buyerName: cleanFullName,
            buyerContact: cleanContact,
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
        const primaryRes = await upsertStudentClassEnrollmentTx(tx, {
          classId: order.classId,
          studentId: targetUser.id,
          batchId: activeBatch.id,
          expiresAt: batchExpiresAt,
          sourceOrderId: order.id,
        });
        enrolledClassCodes.push(primaryRes.classCode);

        if (
          order.orderType === "BUNDLE_2_MODULES" &&
          order.extraClassId &&
          order.extraClassId !== order.classId
        ) {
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

    revalidateTag("classes", { expire: 0 });
    revalidateTag("home-public", { expire: 0 });

    if (!outcome.alreadyLinked && outcome.user.email) {
      await sendAccountApprovedEmail({
        userId: outcome.user.id,
        email: outcome.user.email,
        fullName: outcome.user.fullName,
        username: outcome.user.username,
        classNameOrCode: outcome.enrolledClassCodes.join(", "),
        expiresAt: outcome.expiresAt,
        isAutoIssuedTempPassword: Boolean(outcome.tempPassword),
      }).catch(() => null);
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
        : `Đã tạo tài khoản ${outcome.user.username} và mở quyền học phần ${outcome.enrolledClassCodes.join(
            ", "
          )} thành công!`,
    });
  } catch (err) {
    if (err instanceof ClaimError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Claim order account error:", err);
    return NextResponse.json(
      { error: "Không thể tạo tài khoản cho đơn hàng này lúc này." },
      { status: 500 }
    );
  }
}
