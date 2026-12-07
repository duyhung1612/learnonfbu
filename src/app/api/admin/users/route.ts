import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Prisma, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  generateRandomTempPassword,
  hashPassword,
  isStrongPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  STRONG_PASSWORD_MESSAGE,
} from "@/lib/auth/password";
import { checkClassJoinError } from "@/lib/class-service";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Họ tên phải có ít nhất 2 ký tự."),
  username: z.string().trim().min(2, "MSSV / Tên đăng nhập phải có ít nhất 2 ký tự."),
  role: z.nativeEnum(Role).default(Role.STUDENT),
  isTestAccount: z.boolean().optional().default(false),
  classCodes: z.array(z.string().trim().min(1)).optional(),
  customPassword: z.string().optional(),
});

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const role = searchParams.get("role")?.trim() || "";
  const status = searchParams.get("status")?.trim() || "";
  const classId = searchParams.get("classId")?.trim() || "";

  const where: Prisma.UserWhereInput = {
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { username: { contains: q, mode: "insensitive" } },
            {
              enrollments: {
                some: { class: { code: { contains: q, mode: "insensitive" } } },
              },
            },
          ],
        }
      : {}),
    ...(role && Object.values(Role).includes(role as Role)
      ? { role: role as Role }
      : {}),
    ...(status === "PENDING" || status === "ACTIVE" || status === "LOCKED"
      ? { status }
      : {}),
    ...(classId ? { enrollments: { some: { classId } } } : {}),
  };

  const userSelect = {
    id: true,
    fullName: true,
    username: true,
    role: true,
    status: true,
    isDefaultPassword: true,
    isPremium: true,
    isTestAccount: true,
    createdAt: true,
    approvedAt: true,
    enrollments: {
      select: {
        studentOrder: true,
        class: { select: { id: true, code: true, name: true } },
      },
    },
    _count: {
      select: { attempts: true, createdExams: true },
    },
  } as const;

  const wantsPagination =
    searchParams.has("page") || searchParams.has("pageSize");

  if (!wantsPagination) {
    const users = await prisma.user.findMany({
      where,
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      select: userSelect,
    });
    return NextResponse.json({ users });
  }

  const rawPage = Number(searchParams.get("page"));
  const requestedPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const rawPageSize = Number(searchParams.get("pageSize"));
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(100, Math.floor(rawPageSize))
      : 25;

  const [totalCount, pendingUsers] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      select: userSelect,
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ role: "asc" }, { createdAt: "desc" }],
    skip: (safePage - 1) * pageSize,
    take: pageSize,
    select: userSelect,
  });

  return NextResponse.json({
    users,
    pendingUsers,
    totalCount,
    page: safePage,
    totalPages,
    pageSize,
  });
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

    const username = normalizeUsername(parsed.data.username);
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      return NextResponse.json(
        { error: `Tên đăng nhập / MSSV "${username}" đã tồn tại.` },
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
    const initialPassword = customPw || generateRandomTempPassword(10);

    const passwordHash = await hashPassword(initialPassword);
    const isDefaultPassword = !customPw;
    const mustChangePassword = !customPw;

    const classCodes = Array.from(
      new Set(
        (parsed.data.classCodes || [])
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
      )
    );

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: normalizedFullName,
          username,
          passwordHash,
          role: parsed.data.role,
          status: "ACTIVE",
          approvedAt: new Date(),
          isTestAccount: parsed.data.isTestAccount,
          isDefaultPassword,
          mustChangePassword,
        },
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
          status: true,
          isDefaultPassword: true,
          isTestAccount: true,
          createdAt: true,
          approvedAt: true,
        },
      });

      for (const code of classCodes) {
        const cls = await tx.class.upsert({
          where: { code },
          update: {},
          create: { code, name: `Lớp ${code}` },
          select: { id: true },
        });
        await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${cls.id} FOR UPDATE`;
        const freshCls = await tx.class.findUniqueOrThrow({
          where: { id: cls.id },
          include: {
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
        }
        await tx.classEnrollment.create({
          data: { classId: freshCls.id, studentId: created.id },
        });
      }

      return created;
    });

    if (classCodes.length > 0) {
      revalidateTag("classes", { expire: 0 });
    }

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ADMIN_CREATE_USER",
      detail: `Tạo tài khoản ${user.username} (${user.role})`,
      ipAddress: extractClientIp(request),
    });

    return NextResponse.json(
      {
        user,
        initialPassword,
        message: "Tạo tài khoản thành công.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("CLASS_CAPACITY:")) {
      return NextResponse.json(
        { error: err.message.slice("CLASS_CAPACITY:".length) },
        { status: 409 }
      );
    }
    console.error("Create user error:", err);
    return NextResponse.json(
      { error: "Không thể tạo tài khoản. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
