import { Prisma, PrismaClient, Role, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

type DbClient = PrismaClient | Prisma.TransactionClient;

const DEFAULT_PRIMARY_ADMIN_USERNAMES = ["ADMIN01"];

export function getConfiguredPrimaryAdminUsernames(): Set<string> {
  const names = new Set<string>(DEFAULT_PRIMARY_ADMIN_USERNAMES);
  const candidates = [
    process.env.PRIMARY_ADMIN_USERNAME,
    process.env.SEED_ADMIN_USERNAME,
  ];
  for (const raw of candidates) {
    const clean = (raw || "").trim().toUpperCase();
    if (clean) names.add(clean);
  }
  return names;
}

/**
 * Xác định danh sách ID tài khoản Admin chính được bảo vệ đặc biệt:
 * - Tài khoản Admin tạo sớm nhất chưa bị xóa trong hệ thống.
 * - Các tài khoản Admin có tên đăng nhập trùng PRIMARY_ADMIN_USERNAME / SEED_ADMIN_USERNAME / ADMIN01.
 */
export async function getPrimaryAdminIds(
  db: DbClient = prisma
): Promise<Set<string>> {
  const configuredNames = Array.from(getConfiguredPrimaryAdminUsernames());
  const admins = await db.user.findMany({
    where: {
      role: Role.ADMIN,
      deletedAt: null,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, username: true },
  });

  const ids = new Set<string>();
  if (admins.length === 0) return ids;

  // Admin đầu tiên (tạo sớm nhất) luôn là Admin chính
  ids.add(admins[0].id);

  const nameSet = new Set(configuredNames);
  for (const admin of admins) {
    if (nameSet.has(admin.username.trim().toUpperCase())) {
      ids.add(admin.id);
    }
  }
  return ids;
}

export type SensitiveAdminActionKind = "LOCK" | "DELETE" | "DEMOTE";

export type AdminProtectionEvaluation =
  | {
      ok: true;
      isPrimaryAdmin: boolean;
      confirmedAdminAction: boolean;
    }
  | {
      ok: false;
      status: number;
      code:
        | "SELF_ADMIN_PROTECTED"
        | "LAST_ACTIVE_ADMIN_PROTECTED"
        | "PRIMARY_ADMIN_CONFIRMATION_REQUIRED"
        | "ADMIN_CONFIRMATION_REQUIRED";
      error: string;
      isPrimaryAdmin: boolean;
      requiresAdminConfirmation: boolean;
      targetUsername: string;
    };

const ACTION_VERBS: Record<SensitiveAdminActionKind, string> = {
  LOCK: "khóa",
  DELETE: "xóa vào thùng rác",
  DEMOTE: "hạ vai trò",
};

export async function evaluateAdminAccountAction(
  params: {
    actorId: string;
    target: {
      id: string;
      username: string;
      fullName: string;
      role: Role;
      status: UserStatus;
    };
    action: SensitiveAdminActionKind;
    confirmSensitiveAdminAction?: boolean;
    confirmTargetUsername?: string | null;
    confirmReason?: string | null;
  },
  db: DbClient = prisma
): Promise<AdminProtectionEvaluation> {
  const verb = ACTION_VERBS[params.action];

  if (params.target.id === params.actorId) {
    return {
      ok: false,
      status: 400,
      code: "SELF_ADMIN_PROTECTED",
      error: `Không thể tự ${verb} chính tài khoản Quản trị viên đang đăng nhập.`,
      isPrimaryAdmin: false,
      requiresAdminConfirmation: false,
      targetUsername: params.target.username,
    };
  }

  if (params.target.role !== Role.ADMIN) {
    return {
      ok: true,
      isPrimaryAdmin: false,
      confirmedAdminAction: false,
    };
  }

  const [primaryIds, otherActiveAdminsCount] = await Promise.all([
    getPrimaryAdminIds(db),
    db.user.count({
      where: {
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
        deletedAt: null,
        id: { not: params.target.id },
      },
    }),
  ]);

  const isPrimaryAdmin = primaryIds.has(params.target.id);

  if (otherActiveAdminsCount === 0) {
    return {
      ok: false,
      status: 400,
      code: "LAST_ACTIVE_ADMIN_PROTECTED",
      error: `Không thể ${verb} tài khoản Admin hoạt động duy nhất còn lại của hệ thống để tránh mất quyền quản trị.`,
      isPrimaryAdmin,
      requiresAdminConfirmation: false,
      targetUsername: params.target.username,
    };
  }

  const expectedUsername = params.target.username.trim().toUpperCase();
  const providedUsername = (params.confirmTargetUsername || "")
    .trim()
    .toUpperCase();
  const cleanReason = (params.confirmReason || "").trim();

  const hasValidConfirmation =
    params.confirmSensitiveAdminAction === true &&
    providedUsername === expectedUsername &&
    cleanReason.length >= 5;

  if (!hasValidConfirmation) {
    return {
      ok: false,
      status: 400,
      code: isPrimaryAdmin
        ? "PRIMARY_ADMIN_CONFIRMATION_REQUIRED"
        : "ADMIN_CONFIRMATION_REQUIRED",
      error: isPrimaryAdmin
        ? `Tài khoản ${params.target.username} (${params.target.fullName}) là tài khoản Admin chính được bảo vệ. Để tránh ${verb} nhầm, vui lòng xác nhận rõ, nhập đúng mã "${params.target.username}" và ghi rõ lý do (tối thiểu 5 ký tự).`
        : `Tài khoản ${params.target.username} (${params.target.fullName}) là tài khoản Quản trị viên. Vui lòng xác nhận rõ, nhập đúng mã "${params.target.username}" và ghi rõ lý do (tối thiểu 5 ký tự) trước khi ${verb}.`,
      isPrimaryAdmin,
      requiresAdminConfirmation: true,
      targetUsername: params.target.username,
    };
  }

  return {
    ok: true,
    isPrimaryAdmin,
    confirmedAdminAction: true,
  };
}
