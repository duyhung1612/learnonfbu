import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { MaterialOrderType, PaymentProvider } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/app-settings";
import {
  generateRandomTempPassword,
  generateShareCode,
  hashPassword,
  normalizeUsername,
} from "@/lib/auth/password";
import {
  findDuplicateOrderOrEnrollmentTx,
  getActiveSaleBatch,
} from "@/lib/batch-access";
import {
  buildVietQrImageUrl,
  createOrderStatusToken,
  getVietQrConfig,
} from "@/lib/payments/vietqr-sepay";
import {
  formatBuyerContact,
  isValidBuyerContact,
  normalizeBuyerNameInput,
  normalizeVietnamPhoneInput,
  parseBuyerContact,
  resolveClassMaterialPrice,
  validateBuyerEmailField,
  validateBuyerNameField,
  validateBuyerPhoneField,
} from "@/lib/class-materials";
import { getMomoConfig } from "@/lib/payments/momo";
import {
  extractEmailFromContact,
  sendOrderCreatedEmail,
} from "@/lib/email";
import { extractClientIp, extractXffChain, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

const createMaterialOrderSchema = z.object({
  classId: z.string().trim().min(1, "Thiếu thông tin lớp học phần."),
  extraClassId: z.string().trim().optional().nullable(),
  targetExamId: z.string().trim().optional().nullable(),
  orderType: z
    .enum(["SINGLE_MODULE", "BUNDLE_2_MODULES", "EXTRA_ATTEMPTS"])
    .optional()
    .default("SINGLE_MODULE"),
  paymentProvider: z
    .enum(["MANUAL", "SEPAY_VIETQR", "MOMO"])
    .optional()
    .default("SEPAY_VIETQR"),
  buyerName: z
    .string()
    .trim()
    .max(100, "Họ và tên tối đa 100 ký tự.")
    .optional()
    .nullable(),
  buyerPhone: z
    .string()
    .trim()
    .max(30, "Số điện thoại tối đa 30 ký tự.")
    .optional()
    .nullable(),
  buyerEmail: z
    .string()
    .trim()
    .max(120, "Gmail liên hệ tối đa 120 ký tự.")
    .optional()
    .nullable(),
  buyerContact: z
    .string()
    .trim()
    .max(180, "Thông tin liên hệ tối đa 180 ký tự.")
    .optional()
    .nullable(),
  studentCode: z
    .string()
    .trim()
    .max(30, "Mã sinh viên tối đa 30 ký tự.")
    .optional()
    .nullable(),
  note: z
    .string()
    .trim()
    .max(400, "Ghi chú tối đa 400 ký tự.")
    .optional()
    .nullable(),
  paymentConfirmed: z.boolean().optional().default(false),
  turnstileToken: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const clientIp = extractClientIp(request) || "unknown";
  const xffChain = extractXffChain(request);
  const burst = await consumeDistributedRateLimit({
    key: `public_material_order:${clientIp}`,
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createMaterialOrderSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: issue?.message || "Thông tin đăng ký mua học phần không hợp lệ.",
        field: issue?.path?.[0] ? String(issue.path[0]) : undefined,
      },
      { status: 400 }
    );
  }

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

  const [cls, extraCls, currentUser, settings, activeBatch] = await Promise.all([
    prisma.class.findUnique({
      where: { id: parsed.data.classId },
      select: {
        id: true,
        code: true,
        name: true,
        teacherId: true,
        materialPurchaseEnabled: true,
        materialPrice: true,
        materialPaymentNote: true,
        _count: {
          select: {
            materials: { where: { isVisible: true } },
            examAssignments: {
              where: {
                exam: {
                  deletedAt: null,
                  status: { in: ["PUBLISHED", "CLOSED"] },
                },
              },
            },
          },
        },
      },
    }),
    parsed.data.extraClassId &&
    parsed.data.extraClassId !== parsed.data.classId
      ? prisma.class.findUnique({
          where: { id: parsed.data.extraClassId },
          select: {
            id: true,
            code: true,
            name: true,
            teacherId: true,
            materialPurchaseEnabled: true,
            _count: {
              select: {
                materials: { where: { isVisible: true } },
                examAssignments: {
                  where: {
                    exam: {
                      deletedAt: null,
                      status: { in: ["PUBLISHED", "CLOSED"] },
                    },
                  },
                },
              },
            },
          },
        })
      : Promise.resolve(null),
    getCurrentUser().catch(() => null),
    getAppSettings(),
    getActiveSaleBatch(),
  ]);

  if (!cls) {
    return NextResponse.json(
      { error: "Không tìm thấy học phần / lớp học đã chọn." },
      { status: 404 }
    );
  }

  if (!cls.materialPurchaseEnabled) {
    return NextResponse.json(
      { error: `Lớp ${cls.code} hiện chưa mở đăng ký mua gói học phần.` },
      { status: 400 }
    );
  }

  const orderType = parsed.data.orderType as MaterialOrderType;

  if (
    orderType !== "EXTRA_ATTEMPTS" &&
    cls._count.materials + cls._count.examAssignments === 0
  ) {
    return NextResponse.json(
      {
        error: `Học phần ${cls.code} hiện chưa có bài ôn tập hoặc tài liệu công khai nên tạm chưa mở mua.`,
      },
      { status: 400 }
    );
  }

  if (orderType === "BUNDLE_2_MODULES") {
    if (!extraCls || !extraCls.materialPurchaseEnabled) {
      return NextResponse.json(
        {
          error:
            "Vui lòng chọn học phần thứ 2 hợp lệ để áp dụng gói 2 học phần.",
        },
        { status: 400 }
      );
    }
    if (extraCls._count.materials + extraCls._count.examAssignments === 0) {
      return NextResponse.json(
        {
          error: `Học phần ${extraCls.code} hiện chưa có bài ôn tập hoặc tài liệu công khai nên chưa thể ghép combo.`,
        },
        { status: 400 }
      );
    }
  }

  let validatedExamId: string | null = null;
  if (orderType === "EXTRA_ATTEMPTS") {
    if (!currentUser || currentUser.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập tài khoản sinh viên trước khi mua thêm lượt." },
        { status: 401 }
      );
    }
    if (!parsed.data.targetExamId) {
      return NextResponse.json(
        { error: "Thiếu thông tin bài kiểm tra cần mua thêm lượt." },
        { status: 400 }
      );
    }
    const targetExam = await prisma.exam.findUnique({
      where: { id: parsed.data.targetExamId, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!targetExam) {
      return NextResponse.json(
        { error: "Không tìm thấy bài kiểm tra cần mua thêm lượt." },
        { status: 404 }
      );
    }
    validatedExamId = targetExam.id;
  }

  // Không cho client tự gửi giá — luôn tính theo cấu hình Đợt bán hoặc lớp trên server
  let amountVnd: number;
  if (orderType === "EXTRA_ATTEMPTS") {
    amountVnd = activeBatch.extraAttemptsPrice;
  } else if (orderType === "BUNDLE_2_MODULES") {
    amountVnd = activeBatch.bundle2ModulesPrice;
  } else {
    amountVnd = resolveClassMaterialPrice(
      cls.materialPrice,
      activeBatch.singleModulePrice
    );
  }
  const isFreeClassOrder = orderType === "SINGLE_MODULE" && amountVnd === 0;

  // Mã đơn chuẩn ngắn gọn (không dấu đặc biệt thừa) giúp sinh viên chuyển khoản nhập chính xác & SePay nhận diện 100%
  const safePrefix = "FBU";
  const randomSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const orderCode = `${safePrefix}${randomSuffix}`;

  const normalizedStudentCode = parsed.data.studentCode?.trim()
    ? normalizeUsername(parsed.data.studentCode)
    : currentUser?.role === "STUDENT"
    ? currentUser.username
    : null;

  const linkedUserId: string | null = currentUser?.id ?? null;

  const parsedFromCombined = parseBuyerContact(parsed.data.buyerContact);
  const rawBuyerName = normalizeBuyerNameInput(parsed.data.buyerName);
  const rawBuyerPhone = normalizeVietnamPhoneInput(
    parsed.data.buyerPhone ?? parsedFromCombined.phone
  );
  const rawBuyerEmail = (
    parsed.data.buyerEmail ??
    parsedFromCombined.email ??
    ""
  )
    .trim()
    .toLowerCase();
  const rawBuyerContact = parsed.data.buyerContact?.trim() || "";

  let effectiveBuyerName: string;
  let effectiveBuyerContact: string;

  if (!currentUser || orderType !== "EXTRA_ATTEMPTS") {
    const nameError = validateBuyerNameField(rawBuyerName);
    if (nameError) {
      return NextResponse.json(
        { error: nameError, field: "buyerName" },
        { status: 400 }
      );
    }
    const phoneError = validateBuyerPhoneField(rawBuyerPhone);
    if (phoneError) {
      return NextResponse.json(
        { error: phoneError, field: "buyerPhone" },
        { status: 400 }
      );
    }
    const emailError = validateBuyerEmailField(rawBuyerEmail);
    if (emailError) {
      return NextResponse.json(
        { error: emailError, field: "buyerEmail" },
        { status: 400 }
      );
    }

    effectiveBuyerName = rawBuyerName;
    effectiveBuyerContact = formatBuyerContact({
      phone: rawBuyerPhone,
      email: rawBuyerEmail,
    });
  } else {
    if (rawBuyerName && rawBuyerName.length < 2) {
      return NextResponse.json(
        { error: "Họ và tên cần tối thiểu 2 ký tự.", field: "buyerName" },
        { status: 400 }
      );
    }
    const combinedFromFields = formatBuyerContact({
      phone: rawBuyerPhone,
      email: rawBuyerEmail,
    });
    const candidateContact =
      combinedFromFields || rawBuyerContact || currentUser.email || "";
    if (!isValidBuyerContact(candidateContact)) {
      return NextResponse.json(
        {
          error:
            "Vui lòng nhập số điện thoại hoặc email hợp lệ trước khi tạo đơn hàng.",
          field: "buyerContact",
        },
        { status: 400 }
      );
    }
    effectiveBuyerName = rawBuyerName || currentUser.fullName;
    effectiveBuyerContact = candidateContact;
  }

  const parsedStoredContact = parseBuyerContact(effectiveBuyerContact);
  const contactEmail =
    extractEmailFromContact(effectiveBuyerContact) || parsedStoredContact.email;
  const targetClassIds =
    orderType === "BUNDLE_2_MODULES" && extraCls
      ? [cls.id, extraCls.id]
      : [cls.id];
  const classesStr = extraCls ? `${cls.code}, ${extraCls.code}` : cls.code;

  const lockKeys = Array.from(
    new Set(
      [
        linkedUserId ? `uid:${linkedUserId}` : null,
        normalizedStudentCode ? `code:${normalizedStudentCode}` : null,
        parsedStoredContact.email ? `email:${parsedStoredContact.email}` : null,
        parsedStoredContact.phone ? `phone:${parsedStoredContact.phone}` : null,
      ].filter((v): v is string => Boolean(v))
    )
  ).sort();

  const txResult = await prisma.$transaction(async (tx) => {
    for (const lk of lockKeys) {
      const fullKey = `order:${activeBatch.id}:${lk}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${fullKey}))`;
    }

    const duplicateConflict = await findDuplicateOrderOrEnrollmentTx(tx, {
      batchId: activeBatch.id,
      batchName: activeBatch.name,
      orderType,
      classIds: targetClassIds,
      targetExamId: validatedExamId,
      userId: linkedUserId,
      studentCode: normalizedStudentCode,
      buyerEmail: parsedStoredContact.email,
      buyerPhone: parsedStoredContact.phone,
      checkPending: true,
    });

    if (duplicateConflict) {
      return { conflict: duplicateConflict, created: null };
    }

    if (currentUser && linkedUserId === currentUser.id && contactEmail) {
      await tx.user
        .updateMany({
          where: { id: currentUser.id, email: null },
          data: { email: contactEmail },
        })
        .catch(() => null);
    }

    const createdOrder = await tx.classMaterialOrder.create({
      data: {
        orderCode,
        classId: cls.id,
        extraClassId: orderType === "BUNDLE_2_MODULES" && extraCls ? extraCls.id : null,
        targetExamId: validatedExamId,
        batchId: activeBatch.id,
        orderType,
        paymentProvider: isFreeClassOrder
          ? PaymentProvider.MANUAL
          : (parsed.data.paymentProvider as PaymentProvider),
        userId: linkedUserId,
        buyerName: effectiveBuyerName,
        buyerContact: effectiveBuyerContact,
        studentCode: normalizedStudentCode,
        note: parsed.data.note?.trim() || null,
        amountVnd,
        paymentConfirmed: isFreeClassOrder
          ? false
          : Boolean(parsed.data.paymentConfirmed),
        status: "PENDING",
      },
      select: {
        id: true,
        orderCode: true,
        orderType: true,
        paymentProvider: true,
        buyerName: true,
        buyerContact: true,
        studentCode: true,
        amountVnd: true,
        paymentConfirmed: true,
        status: true,
        createdAt: true,
      },
    });

    return { conflict: null, created: createdOrder };
  });

  if (txResult.conflict) {
    const conflict = txResult.conflict;
    const overlapStr = conflict.classCodes.join(", ") || classesStr;
    let errorMsg: string;
    if (conflict.kind === "ALREADY_ENROLLED") {
      errorMsg = currentUser
        ? `Tài khoản ${currentUser.username} đã vào học phần ${overlapStr} trong ${activeBatch.name} rồi nên không cần tạo thêm đơn. Hãy vào trang Sinh viên để học ngay.`
        : `Số điện thoại hoặc Gmail này đã vào học phần ${overlapStr} trong ${activeBatch.name} rồi nên không thể tạo thêm đơn trùng. Vui lòng kiểm tra Gmail để đăng nhập vào học ngay, hoặc nhắn CSKH nếu bạn quên mật khẩu.`;
    } else if (orderType === "EXTRA_ATTEMPTS") {
      errorMsg = `Bạn đang có đơn mua thêm lượt ${conflict.existingOrderCode} chờ thanh toán cho bài kiểm tra này. Vui lòng hoàn tất đơn hiện có thay vì tạo thêm đơn trùng.`;
    } else {
      errorMsg = `Bạn đang có đơn ${conflict.existingOrderCode} chờ thanh toán cho học phần ${overlapStr} trong ${activeBatch.name}. Vui lòng mở lại đơn ${conflict.existingOrderCode} để thanh toán thay vì tạo đơn trùng.`;
    }

    return NextResponse.json(
      {
        error: errorMsg,
        duplicateType: conflict.kind,
        duplicateClassCodes: conflict.classCodes,
        existingOrderCode:
          conflict.kind === "PENDING_ORDER" ? conflict.existingOrderCode : null,
        isLoggedIn: Boolean(currentUser),
      },
      { status: 409 }
    );
  }

  const created = txResult.created!;
  const statusToken = createOrderStatusToken(created.orderCode);

  if (isFreeClassOrder) {
    // LUẬT MỚI: Lớp miễn phí KHÔNG tự mở lớp, KHÔNG tự kích hoạt tài khoản, KHÔNG tự đăng nhập,
    // KHÔNG gửi thư "vào lớp thành công". Chỉ ghi nhận yêu cầu CHỜ DUYỆT để Admin/giảng viên lớp đó duyệt.
    const now = new Date();
    let targetStudentId: string | null =
      currentUser?.role === "STUDENT" ? currentUser.id : null;
    let targetUsername: string | null =
      currentUser?.role === "STUDENT" ? currentUser.username : normalizedStudentCode;
    let pendingUserCreated = false;

    if (currentUser?.role === "STUDENT") {
      const existingEnr = await prisma.classEnrollment.findUnique({
        where: { classId_studentId: { classId: cls.id, studentId: currentUser.id } },
        select: { id: true, approvalStatus: true },
      });
      if (!existingEnr) {
        await prisma.classEnrollment.create({
          data: {
            classId: cls.id,
            studentId: currentUser.id,
            batchId: activeBatch.id,
            expiresAt: activeBatch.endsAt,
            sourceOrderId: created.id,
            approvalStatus: "PENDING",
            requestSource: "WEB_DIRECT",
            requestedAt: now,
            requestName: effectiveBuyerName,
            requestEmail: parsedStoredContact.email,
            requestPhone: parsedStoredContact.phone,
            requestNote: parsed.data.note?.trim() || null,
          },
        });
      } else if (existingEnr.approvalStatus === "REJECTED") {
        await prisma.classEnrollment.update({
          where: { id: existingEnr.id },
          data: {
            approvalStatus: "PENDING",
            requestSource: "WEB_DIRECT",
            requestedAt: now,
            approvedAt: null,
            approvedById: null,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
            sourceOrderId: created.id,
            requestName: effectiveBuyerName,
            requestEmail: parsedStoredContact.email,
            requestPhone: parsedStoredContact.phone,
            requestNote: parsed.data.note?.trim() || null,
          },
        });
      }
    } else {
      // Khách chưa đăng nhập: kiểm tra trùng email/MSSV/SĐT trước khi tạo tài khoản PENDING mới
      const matchedExisting = await prisma.user.findFirst({
        where: {
          role: "STUDENT",
          OR: [
            ...(normalizedStudentCode ? [{ username: normalizedStudentCode }] : []),
            ...(parsedStoredContact.email
              ? [{ email: { equals: parsedStoredContact.email, mode: "insensitive" as const } }]
              : []),
            ...(parsedStoredContact.phone ? [{ phone: parsedStoredContact.phone }] : []),
          ],
        },
        select: { id: true, username: true },
      });

      if (!matchedExisting) {
        let candidateUsername = "";
        for (let attempt = 0; attempt < 8; attempt++) {
          const cand = `FBU${generateShareCode(6)}`;
          const dup = await prisma.user.findUnique({
            where: { username: cand },
            select: { id: true },
          });
          if (!dup) {
            candidateUsername = cand;
            break;
          }
        }
        if (candidateUsername) {
          const placeholderPwHash = await hashPassword(generateRandomTempPassword(16));
          const createdPending = await prisma.user.create({
            data: {
              fullName: effectiveBuyerName,
              username: candidateUsername,
              email: parsedStoredContact.email,
              phone: parsedStoredContact.phone,
              passwordHash: placeholderPwHash,
              role: "STUDENT",
              status: "PENDING",
              registrationSource: "WEB_DIRECT",
              approvedAt: null,
              isDefaultPassword: true,
              mustChangePassword: true,
            },
            select: { id: true, username: true },
          });
          targetStudentId = createdPending.id;
          targetUsername = createdPending.username;
          pendingUserCreated = true;

          await prisma.classMaterialOrder.update({
            where: { id: created.id },
            data: {
              userId: createdPending.id,
              studentCode: createdPending.username,
              approvalStatus: "PENDING",
              paymentConfirmed: false,
            },
          });

          await prisma.classEnrollment.create({
            data: {
              classId: cls.id,
              studentId: createdPending.id,
              batchId: activeBatch.id,
              expiresAt: activeBatch.endsAt,
              sourceOrderId: created.id,
              approvalStatus: "PENDING",
              requestSource: "WEB_DIRECT",
              requestedAt: now,
              requestName: effectiveBuyerName,
              requestEmail: parsedStoredContact.email,
              requestPhone: parsedStoredContact.phone,
              requestNote: parsed.data.note?.trim() || null,
            },
          });
        }
      }
      // Nếu đã trùng tài khoản sẵn có mà khách chưa đăng nhập: giữ nguyên đơn PENDING cho Admin/giảng viên kiểm tra,
      // không tự gắn/kích hoạt/tiết lộ thông tin tài khoản.
    }

    if (pendingUserCreated) {
      revalidateCacheTagsNow(CACHE_TAGS.studentStatusCounts);
    }

    const notifyEmail = parsedStoredContact.email || currentUser?.email || null;
    const { createDedupedUserNotifications, notifyAllAdmins } = await import(
      "@/lib/account-lifecycle"
    );
    if (targetStudentId) {
      await createDedupedUserNotifications([
        {
          userId: targetStudentId,
          type: "CLASS_ENROLL_PENDING",
          title: `Đã gửi yêu cầu vào lớp ${cls.code}`,
          message: `Yêu cầu vào lớp ${cls.code} (${cls.name}) đang chờ Admin hoặc giảng viên phụ trách duyệt.`,
          actionUrl: `/student/classes?classId=${encodeURIComponent(cls.id)}`,
          refId: `free_enroll:${created.id}`,
        },
      ]);
    }
    await notifyAllAdmins({
      type: "ADMIN_NEW_ORDER",
      title: `Yêu cầu vào lớp ${cls.code} (${created.orderCode})`,
      message: `${effectiveBuyerName}${targetUsername ? ` (${targetUsername})` : ""} vừa gửi yêu cầu vào lớp ${cls.code} (mã đơn ${created.orderCode}, 0đ) đang chờ duyệt.`,
      actionUrl: `/admin/feedback?tab=orders&orderCode=${encodeURIComponent(created.orderCode)}&q=${encodeURIComponent(created.orderCode)}`,
      refId: `order:${created.id}`,
    });
    if (cls.teacherId) {
      await createDedupedUserNotifications([
        {
          userId: cls.teacherId,
          type: "TEACHER_NEW_ORDER",
          title: `Yêu cầu vào lớp ${cls.code} (${created.orderCode})`,
          message: `${effectiveBuyerName}${targetUsername ? ` (${targetUsername})` : ""} vừa gửi yêu cầu vào lớp ${cls.code} (mã đơn ${created.orderCode}) đang chờ duyệt.`,
          actionUrl: `/teacher/classes?classId=${encodeURIComponent(cls.id)}&tab=materials&orderCode=${encodeURIComponent(created.orderCode)}`,
          refId: `order:${created.id}`,
        },
      ]);
    }
    void notifyEmail;

    recordAccessLogAsync({
      userId: targetStudentId ?? currentUser?.id ?? linkedUserId,
      username:
        targetUsername ?? currentUser?.username ?? normalizedStudentCode ?? "GUEST",
      action: "PUBLIC_FREE_CLASS_ENROLL",
      detail: `Gửi yêu cầu vào lớp miễn phí ${cls.code} (${created.orderCode}) — ${effectiveBuyerName} [CHỜ DUYỆT]`,
      ipAddress: clientIp === "unknown" ? null : clientIp,
      xffChain,
    });

    return NextResponse.json(
      {
        ok: true,
        isFreeEnrollment: true,
        requiresApproval: true,
        approvalStatus: "PENDING" as const,
        order: {
          ...created,
          status: "PENDING" as const,
          approvalStatus: "PENDING" as const,
          paymentConfirmed: false,
          studentCode: targetUsername ?? created.studentCode,
          buyerPhone: parsedStoredContact.phone,
          buyerEmail: parsedStoredContact.email,
          createdAt: created.createdAt.toISOString(),
          classCode: cls.code,
          className: cls.name,
          extraClassCode: null,
          extraClassName: null,
          batchName: activeBatch.name,
          batchEndsAt: activeBatch.endsAt.toISOString(),
          hasLinkedStudent: Boolean(targetStudentId),
          hasBill: false,
          paymentNote: null,
          isFreeEnrollment: true,
          accountCreated: false,
          credentialsEmailed: false,
          autoSignedIn: false,
          accountIssuanceBlockedReason: null,
        },
        vietQrUrl: null,
        vietQrConfig: null,
        momoAvailable: false,
        statusToken,
        message: `Đã gửi yêu cầu vào lớp ${cls.code}! Yêu cầu đang chờ Admin hoặc giảng viên phụ trách duyệt. Bạn chưa thể vào lớp/làm bài cho đến khi được duyệt.`,
      },
      { status: 201 }
    );
  }

  const vietQrConfig = getVietQrConfig();
  const vietQrUrl = buildVietQrImageUrl({
    amountVnd,
    orderCode: created.orderCode,
  });
  const momoAvailable = Boolean(getMomoConfig());
  const classCodesLabel = extraCls ? `${cls.code}, ${extraCls.code}` : cls.code;
  const recipientEmail = contactEmail || currentUser?.email;

  if (recipientEmail) {
    const bankLine = vietQrConfig
      ? `${vietQrConfig.bankCode} - STK ${vietQrConfig.accountNumber} (${vietQrConfig.accountName})`
      : cls.materialPaymentNote || settings.supportBankInfo || null;
    await sendOrderCreatedEmail({
      orderId: created.id,
      orderCode: created.orderCode,
      orderType,
      email: recipientEmail,
      recipientName: effectiveBuyerName,
      classNameOrCode: classCodesLabel,
      amountVnd,
      bankInfoText: bankLine,
      userId: currentUser?.id ?? linkedUserId,
    }).catch(() => null);
  }

  recordAccessLogAsync({
    userId: currentUser?.id ?? linkedUserId,
    username: currentUser?.username ?? normalizedStudentCode ?? "GUEST",
    action: "PUBLIC_MATERIAL_ORDER",
    detail: `Tạo đơn ${created.orderCode} [${orderType}] lớp ${cls.code}${
      extraCls ? ` + ${extraCls.code}` : ""
    } (${amountVnd.toLocaleString("vi-VN")}đ)${
      created.paymentConfirmed ? " [Đã báo CK]" : ""
    }`,
    ipAddress: clientIp === "unknown" ? null : clientIp,
    xffChain,
  });

  const { createDedupedUserNotifications: createOrderNotifs, notifyAllAdmins: notifyAdminsOrder } =
    await import("@/lib/account-lifecycle");
  await notifyAdminsOrder({
    type: "ADMIN_NEW_ORDER",
    title: `Đơn hàng mới ${created.orderCode} (${classCodesLabel})`,
    message: `${effectiveBuyerName}${normalizedStudentCode ? ` (${normalizedStudentCode})` : ""} tạo đơn ${created.orderCode} lớp ${classCodesLabel} (${amountVnd.toLocaleString("vi-VN")}đ).`,
    actionUrl: `/admin/feedback?tab=orders&orderCode=${encodeURIComponent(created.orderCode)}&q=${encodeURIComponent(created.orderCode)}`,
    refId: `order:${created.id}`,
  });
  const teacherOrderTargets = [
    ...(cls.teacherId ? [{ teacherId: cls.teacherId, classId: cls.id, classCode: cls.code }] : []),
    ...(extraCls?.teacherId && extraCls.teacherId !== cls.teacherId
      ? [{ teacherId: extraCls.teacherId, classId: extraCls.id, classCode: extraCls.code }]
      : []),
  ];
  if (teacherOrderTargets.length > 0) {
    await createOrderNotifs(
      teacherOrderTargets.map((t) => ({
        userId: t.teacherId,
        type: "TEACHER_NEW_ORDER",
        title: `Đơn mới lớp ${t.classCode}: ${created.orderCode}`,
        message: `${effectiveBuyerName}${normalizedStudentCode ? ` (${normalizedStudentCode})` : ""} tạo đơn ${created.orderCode} lớp ${classCodesLabel} (${amountVnd.toLocaleString("vi-VN")}đ).`,
        actionUrl: `/teacher/classes?classId=${encodeURIComponent(t.classId)}&tab=materials&orderCode=${encodeURIComponent(created.orderCode)}`,
        refId: `order:${created.id}`,
      }))
    );
  }

  return NextResponse.json(
    {
      ok: true,
      order: {
        ...created,
        buyerPhone: parsedStoredContact.phone,
        buyerEmail: parsedStoredContact.email,
        createdAt: created.createdAt.toISOString(),
        classCode: cls.code,
        className: cls.name,
        extraClassCode: extraCls?.code ?? null,
        extraClassName: extraCls?.name ?? null,
        batchName: activeBatch.name,
        batchEndsAt: activeBatch.endsAt.toISOString(),
        hasLinkedStudent: Boolean(linkedUserId),
        hasBill: false,
        paymentNote:
          cls.materialPaymentNote || settings.supportBankInfo || null,
      },
      vietQrUrl,
      vietQrConfig: vietQrConfig
        ? {
            bankCode: vietQrConfig.bankCode,
            accountNumber: vietQrConfig.accountNumber,
            accountName: vietQrConfig.accountName,
          }
        : null,
      momoAvailable,
      statusToken,
      message: `Đã tạo mã đơn ${created.orderCode} (${amountVnd.toLocaleString(
        "vi-VN"
      )}đ).`,
    },
    { status: 201 }
  );
}
