import { Prisma, PrismaClient } from "@prisma/client";
import { normalizeUsername } from "@/lib/auth/password";
import { normalizeOptionalEmail } from "@/lib/email-utils";
import {
  formatConflictMessage,
  normalizePhoneDigitsForMatch,
  validateOptionalVietnamPhone,
  type AdminCreateConflictItem,
} from "@/lib/admin-user-shared";

export * from "@/lib/admin-user-shared";

const CONFLICT_USER_SELECT = {
  id: true,
  username: true,
  fullName: true,
  role: true,
  status: true,
  email: true,
  phone: true,
} as const;

type ConflictDbClient = Pick<PrismaClient, "user" | "$queryRaw"> | Prisma.TransactionClient;

export async function findUserCreationConflicts(
  db: ConflictDbClient,
  input: {
    username?: string | null;
    email?: string | null;
    phone?: string | null;
    excludeUserId?: string;
  }
): Promise<AdminCreateConflictItem[]> {
  const rawUsername = (input.username || "").trim();
  const cleanUsername = rawUsername ? normalizeUsername(rawUsername) : "";
  const cleanEmail = normalizeOptionalEmail(input.email);
  const phoneParsed = validateOptionalVietnamPhone(input.phone);
  const cleanPhone = phoneParsed.ok ? phoneParsed.value : null;
  const phoneLast9 =
    cleanPhone && /^0([1-9]\d{8})$/.test(cleanPhone) ? cleanPhone.slice(1) : null;
  const excludeId = input.excludeUserId?.trim() || undefined;

  const [usernameHit, emailHit, phoneCandidateIds] = await Promise.all([
    cleanUsername
      ? db.user.findFirst({
          where: {
            username: { equals: cleanUsername, mode: "insensitive" },
            deletedAt: null,
            ...(excludeId ? { id: { not: excludeId } } : {}),
          },
          select: CONFLICT_USER_SELECT,
        })
      : Promise.resolve(null),
    cleanEmail
      ? db.user.findFirst({
          where: {
            email: { equals: cleanEmail, mode: "insensitive" },
            deletedAt: null,
            ...(excludeId ? { id: { not: excludeId } } : {}),
          },
          select: CONFLICT_USER_SELECT,
        })
      : Promise.resolve(null),
    phoneLast9
      ? excludeId
        ? db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT "id" FROM "User"
            WHERE "phone" IS NOT NULL
              AND "deletedAt" IS NULL
              AND "id" <> ${excludeId}
              AND RIGHT(regexp_replace("phone", '[^0-9]', '', 'g'), 9) = ${phoneLast9}
            LIMIT 10
          `)
        : db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT "id" FROM "User"
            WHERE "phone" IS NOT NULL
              AND "deletedAt" IS NULL
              AND RIGHT(regexp_replace("phone", '[^0-9]', '', 'g'), 9) = ${phoneLast9}
            LIMIT 10
          `)
      : Promise.resolve([]),
  ]);

  let phoneHit: (typeof usernameHit) | null = null;
  const filteredPhoneIds = phoneCandidateIds
    .map((r) => r.id)
    .filter((cid) => !excludeId || cid !== excludeId);
  if (phoneLast9 && filteredPhoneIds.length > 0) {
    const candidates = await db.user.findMany({
      where: { id: { in: filteredPhoneIds } },
      select: CONFLICT_USER_SELECT,
    });
    phoneHit =
      candidates.find((c) => {
        if (excludeId && c.id === excludeId) return false;
        const d = normalizePhoneDigitsForMatch(c.phone);
        if (!d) return false;
        return d === cleanPhone || (d.length >= 9 && d.slice(-9) === phoneLast9);
      }) ?? null;
  }

  const conflicts: AdminCreateConflictItem[] = [];
  if (usernameHit) {
    conflicts.push({
      field: "username",
      fieldLabel: "Mã sinh viên / Tên ĐN",
      value: cleanUsername,
      conflictUser: usernameHit,
      message: formatConflictMessage({
        field: "username",
        value: cleanUsername,
        conflictUser: usernameHit,
      }),
    });
  }
  if (emailHit) {
    conflicts.push({
      field: "email",
      fieldLabel: "Gmail",
      value: cleanEmail!,
      conflictUser: emailHit,
      message: formatConflictMessage({
        field: "email",
        value: cleanEmail!,
        conflictUser: emailHit,
      }),
    });
  }
  if (phoneHit) {
    conflicts.push({
      field: "phone",
      fieldLabel: "Số điện thoại",
      value: cleanPhone!,
      conflictUser: phoneHit,
      message: formatConflictMessage({
        field: "phone",
        value: cleanPhone!,
        conflictUser: phoneHit,
      }),
    });
  }

  return conflicts;
}
