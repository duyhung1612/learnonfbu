import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  parseAdminUsersFilters,
  queryAdminUsersList,
} from "@/lib/admin-users-query";
import {
  generateRandomTempPassword,
  hashPassword,
  isStrongPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
  validateRealVietnameseFullName,
} from "@/lib/auth/password";
import {
  findUserCreationConflicts,
  normalizeAdminMajorInput,
  validateOptionalVietnamPhone,
} from "@/lib/admin-user-create";
import { checkClassJoinError } from "@/lib/class-service";
import { isValidEmailFormat, normalizeOptionalEmail, sendAdminCreatedAccountEmail } from "@/lib/email";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const USERNAME_CHAR_RE = /^[A-Za-z0-9._-]{2,30}$/;

const createUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự.")
    .max(100, "Họ tên tối đa 100 ký tự."),
  username: z
    .string()
    .trim()
    .min(2, "MSV / Mã tài khoản phải có ít nhất 2 ký tự.")
    .max(30, "MSV / Mã tài khoản tối đa 30 ký tự."),
  phone: z.string().trim().max(25, "Số điện thoại quá dài.").optional().nullable(),
  email: z.string().trim().max(120, "Gmail tối đa 120 ký tự.").optional().nullable(),
  major: z.string().trim().max(100, "Ngành học tối đa 100 ký tự.").optional().nullable(),
  role: z.nativeEnum(Role).default(Role.STUDENT),
  isTestAccount: z.boolean().optional().default(false),
  classIds: z.array(z.string().trim().min(1)).optional(),
  classCodes: z.array(z.string().trim().min(1)).optional(),
  customPassword: z.string().optional(),
});

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
  await prisma.user
    .updateMany({
      where: {
        id: guard.user.id,
        OR: [
          { lastActiveAt: null },
          { lastOfflineAt: { not: null } },
          { lastActiveAt: { lt: fiveMinAgo } },
        ],
      },
      data: { lastActiveAt: new Date(), lastOfflineAt: null },
    })
    .catch(() => null);

  const { searchParams } = new URL(request.url);
  const filters = parseAdminUsersFilters({
    q: searchParams.get("q"),
    role: searchParams.get("role"),
    status: searchParams.get("status"),
    classId: searchParams.get("classId"),
    tier: searchParams.get("tier"),
    online: searchParams.get("online"),
    page: searchParams.get("page"),
    pageSize: searchParams.get("pageSize"),
  });

  const wantsPagination =
    searchParams.has("page") || searchParams.has("pageSize");

  if (!wantsPagination) {
    const result = await queryAdminUsersList({
      ...filters,
      page: 1,
      pageSize: 500,
      includePending: false,
    });
    return NextResponse.json(
      {
        users: result.users,
        totalCount: result.totalCount,
        overallCount: result.overallCount,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const result = await queryAdminUsersList({
    ...filters,
    includePending: true,
  });

  return NextResponse.json(
    {
      users: result.users,
      pendingUsers: result.pendingUsers,
      totalCount: result.totalCount,
      overallCount: result.overallCount,
      page: result.page,
      totalPages: result.totalPages,
      pageSize: result.pageSize,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const rawUsernameNoSpaces = parsed.data.username.trim().replace(/\s+/g, "");
    if (!USERNAME_CHAR_RE.test(rawUsernameNoSpaces)) {
      return NextResponse.json(
        {
          error:
            "MSV / Mã tài khoản chỉ gồm 2–30 ký tự chữ không dấu, chữ số, dấu chấm (.), gạch dưới (_) hoặc gạch ngang (-).",
        },
        { status: 400 }
      );
    }
    const username = normalizeUsername(rawUsernameNoSpaces);

    const phoneRes = validateOptionalVietnamPhone(parsed.data.phone);
    if (!phoneRes.ok) {
      return NextResponse.json({ error: phoneRes.error }, { status: 400 });
    }
    const cleanPhone = phoneRes.value;

    const rawEmail = (parsed.data.email || "").trim();
    if (rawEmail && !isValidEmailFormat(rawEmail)) {
      return NextResponse.json(
        { error: "Địa chỉ Gmail / Email không đúng định dạng (ví dụ: sinhvien@gmail.com)." },
        { status: 400 }
      );
    }
    const cleanEmail = rawEmail ? normalizeOptionalEmail(rawEmail) : null;
    const cleanMajor = normalizeAdminMajorInput(parsed.data.major);

    const conflicts = await findUserCreationConflicts(prisma, {
      username,
      email: cleanEmail,
      phone: cleanPhone,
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

    const customPw = parsed.data.customPassword?.trim() || "";
    if (customPw && !isStrongPassword(customPw)) {
      return NextResponse.json(
        { error: STRONG_PASSWORD_MESSAGE },
        { status: 400 }
      );
    }

    const normalizedFullName = normalizeVietnameseFullName(parsed.data.fullName);
    const fullNameError = validateRealVietnameseFullName(normalizedFullName);
    if (fullNameError) {
      return NextResponse.json({ error: fullNameError }, { status: 400 });
    }
    const initialPassword = customPw || generateRandomTempPassword(10);

    const passwordHash = await hashPassword(initialPassword);
    const isDefaultPassword = !customPw;
    const mustChangePassword = !customPw;

    const requestedClassIds = Array.from(
      new Set((parsed.data.classIds || []).map((id) => id.trim()).filter(Boolean))
    );
    const requestedClassCodes = Array.from(
      new Set(
        (parsed.data.classCodes || [])
          .map((c) => c.trim().replace(/\s+/g, "").toUpperCase())
          .filter(Boolean)
      )
    );

    const txResult = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: normalizedFullName,
          username,
          email: cleanEmail,
          phone: cleanPhone,
          major: cleanMajor,
          passwordHash,
          role: parsed.data.role,
          status: "ACTIVE",
          registrationSource: "ADMIN_CREATED",
          approvedAt: new Date(),
          approvedById: guard.user.id,
          isTestAccount: parsed.data.isTestAccount,
          isDefaultPassword,
          mustChangePassword,
          mustCompleteProfile: false,
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          email: true,
          phone: true,
          major: true,
          role: true,
          status: true,
          isDefaultPassword: true,
          mustChangePassword: true,
          isTestAccount: true,
          createdAt: true,
          approvedAt: true,
        },
      });

      const resolvedClasses: Array<{
        id: string;
        code: string;
        name: string;
        teacherId: string | null;
      }> = [];

      if (requestedClassIds.length > 0) {
        const foundByIds = await tx.class.findMany({
          where: { id: { in: requestedClassIds } },
          select: { id: true, code: true, name: true, teacherId: true },
        });
        if (foundByIds.length !== requestedClassIds.length) {
          throw new Error("CLASS_NOT_FOUND");
        }
        resolvedClasses.push(...foundByIds);
      }

      for (const code of requestedClassCodes) {
        if (resolvedClasses.some((c) => c.code === code)) continue;
        const upserted = await tx.class.upsert({
          where: { code },
          update: {},
          create: { code, name: `Lớp ${code}`, isOpen: true },
          select: { id: true, code: true, name: true, teacherId: true },
        });
        resolvedClasses.push(upserted);
      }

      const assignedClassLabels: string[] = [];
      const teacherAssignedNotes: string[] = [];

      for (const targetCls of resolvedClasses) {
        await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${targetCls.id} FOR UPDATE`;
        const freshCls = await tx.class.findUniqueOrThrow({
          where: { id: targetCls.id },
          include: {
            teacher: { select: { id: true, fullName: true, username: true } },
            _count: {
              select: {
                enrollments: { where: { student: { isTestAccount: false } } },
              },
            },
          },
        });

        if (parsed.data.role === Role.STUDENT && !parsed.data.isTestAccount) {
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
              studentId: created.id,
              batchId: null,
              expiresAt: null,
              approvalStatus: "APPROVED",
              requestSource: "ADMIN_CREATED",
              requestedAt: new Date(),
              approvedAt: new Date(),
              approvedById: guard.user.id,
            },
          });
          assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
        } else if (parsed.data.role === Role.TEACHER) {
          if (!freshCls.teacherId) {
            await tx.class.update({
              where: { id: freshCls.id },
              data: { teacherId: created.id },
            });
            assignedClassLabels.push(`${freshCls.code} — ${freshCls.name} (Phụ trách)`);
          } else {
            await tx.classEnrollment.create({
              data: {
                classId: freshCls.id,
                studentId: created.id,
                approvalStatus: "APPROVED",
                requestSource: "ADMIN_CREATED",
                requestedAt: new Date(),
                approvedAt: new Date(),
                approvedById: guard.user.id,
              },
            });
            assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
            if (freshCls.teacher && freshCls.teacher.id !== created.id) {
              teacherAssignedNotes.push(
                `Lớp ${freshCls.code} hiện đang có giảng viên ${freshCls.teacher.fullName} phụ trách chính nên vẫn giữ nguyên quyền phụ trách chính.`
              );
            }
          }
        } else {
          await tx.classEnrollment.create({
            data: {
              classId: freshCls.id,
              studentId: created.id,
              approvalStatus: "APPROVED",
              requestSource: "ADMIN_CREATED",
              requestedAt: new Date(),
              approvedAt: new Date(),
              approvedById: guard.user.id,
            },
          });
          assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
        }
      }

      return {
        created,
        assignedClassLabels,
        teacherAssignedNotes,
        hasClassChanges: resolvedClasses.length > 0,
      };
    });

    const tagsToBust: Array<typeof CACHE_TAGS[keyof typeof CACHE_TAGS]> = [
      CACHE_TAGS.studentStatusCounts,
    ];
    if (txResult.hasClassChanges) {
      tagsToBust.push(CACHE_TAGS.classes, CACHE_TAGS.registerClasses);
    }
    if (parsed.data.isTestAccount) {
      tagsToBust.push(CACHE_TAGS.testAccountStats);
    }
    if (
      parsed.data.role === Role.TEACHER ||
      parsed.data.role === Role.STUDENT ||
      txResult.hasClassChanges
    ) {
      tagsToBust.push(CACHE_TAGS.homePublic, CACHE_TAGS.leaderboard);
    }
    revalidateCacheTagsNow(...tagsToBust);

    let emailSent = false;
    let emailStatus: string = cleanEmail ? "PENDING" : "NO_EMAIL";
    if (cleanEmail) {
      const mailRes = await sendAdminCreatedAccountEmail({
        userId: txResult.created.id,
        email: cleanEmail,
        fullName: txResult.created.fullName,
        username: txResult.created.username,
        tempPassword: initialPassword,
        role: txResult.created.role,
        major: txResult.created.major,
        classLabels: txResult.assignedClassLabels,
      }).catch(() => ({ delivered: false, status: "FAILED" }));
      emailSent = mailRes.delivered;
      emailStatus = mailRes.status;
    }

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ADMIN_CREATE_USER",
      detail: `Tạo tài khoản ${txResult.created.username} (${txResult.created.role})${
        cleanMajor ? ` · Ngành: ${cleanMajor}` : ""
      }${
        txResult.assignedClassLabels.length > 0
          ? ` · Lớp: ${txResult.assignedClassLabels.join(", ")}`
          : ""
      }${cleanEmail ? ` · Gmail: ${emailStatus}` : ""}`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json(
      {
        user: txResult.created,
        initialPassword,
        assignedClasses: txResult.assignedClassLabels,
        teacherAssignedNotes: txResult.teacherAssignedNotes,
        emailSent,
        emailStatus,
        emailTarget: cleanEmail,
        message: "Tạo tài khoản thành công.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "CLASS_NOT_FOUND") {
        return NextResponse.json(
          { error: "Một trong các lớp học phần được chọn không tồn tại." },
          { status: 400 }
        );
      }
      if (err.message.startsWith("CLASS_CAPACITY:")) {
        return NextResponse.json(
          { error: err.message.slice("CLASS_CAPACITY:".length) },
          { status: 409 }
        );
      }
    }
    console.error("Create user error:", err);
    return NextResponse.json(
      { error: "Không thể tạo tài khoản. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
