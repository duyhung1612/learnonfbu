import { NextResponse } from "next/server";
import { Gender, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_SHOP_CATALOG,
  EquippedCharacter,
  getDefaultEquippedCharacter,
  normalizeEquippedCharacter,
} from "@/lib/avatar-shop";
import { extractClientIp, recordAccessLogAsync } from "@/lib/access-log";
import { burstRateLimitResponse, consumeBurstRateLimit } from "@/lib/rate-limit";

const shopActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("BUY"),
    itemKey: z.string().min(1),
  }),
  z.object({
    action: z.literal("EQUIP"),
    itemKey: z.string().min(1),
  }),
  z.object({
    action: z.literal("SET_GENDER"),
    gender: z.nativeEnum(Gender),
  }),
]);

export async function buildAvatarShopState(userId: string) {
  const [user, earnedAgg, purchases] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        gender: true,
        spentVirtualCoins: true,
        equippedCharacter: true,
      },
    }),
    prisma.diligenceLog.aggregate({
      where: { userId },
      _sum: { points: true },
    }),
    prisma.userAvatarPurchase.findMany({
      where: { userId },
      select: { itemId: true },
    }),
  ]);

  const totalEarnedCoins = earnedAgg._sum.points ?? 0;
  const availableCoins = Math.max(0, totalEarnedCoins - user.spentVirtualCoins);
  const freeKeys = AVATAR_SHOP_CATALOG.filter((i) => i.priceCoins === 0).map(
    (i) => i.key
  );
  const isStaff = user.role !== "STUDENT";
  const unlockedKeys = isStaff
    ? AVATAR_SHOP_CATALOG.map((i) => i.key)
    : Array.from(
        new Set([...freeKeys, ...purchases.map((p) => p.itemId)])
      );

  return {
    totalEarnedCoins,
    spentCoins: user.spentVirtualCoins,
    availableCoins,
    staffFreeUnlock: isStaff,
    gender: user.gender,
    equippedCharacter: normalizeEquippedCharacter(
      user.equippedCharacter,
      user.gender
    ),
    unlockedKeys,
    catalog: AVATAR_SHOP_CATALOG,
  };
}

export async function GET() {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const state = await buildAvatarShopState(guard.user.id);
  return NextResponse.json(state);
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;

  const burst = consumeBurstRateLimit({
    key: `avatar_shop:${guard.user.id}`,
    maxRequests: 45,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Thao tác cửa hàng Xu Chăm quá nhanh. Vui lòng đợi ít giây.",
      burst.retryAfterSeconds
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = shopActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Yêu cầu cửa hàng nhân vật không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;

  if (d.action === "SET_GENDER") {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: guard.user.id },
      select: { equippedCharacter: true, gender: true },
    });
    const cur = normalizeEquippedCharacter(user.equippedCharacter, user.gender);
    // Nếu đang dùng tóc mặc định theo giới tính cũ thì đổi tương ứng
    const nextEq: EquippedCharacter = {
      ...cur,
      hair:
        cur.hair === "hair_short" || cur.hair === "hair_long"
          ? getDefaultEquippedCharacter(d.gender).hair
          : cur.hair,
    };
    await prisma.user.update({
      where: { id: guard.user.id },
      data: {
        gender: d.gender,
        equippedCharacter: nextEq as unknown as Prisma.InputJsonValue,
      },
    });
    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã chuyển nhân vật sang giới tính ${
        d.gender === "FEMALE" ? "Nữ" : "Nam"
      }.`,
    });
  }

  const item = AVATAR_ITEM_BY_KEY.get(d.itemKey);
  if (!item) {
    return NextResponse.json(
      { error: "Không tìm thấy vật phẩm trong cửa hàng Xu Chăm." },
      { status: 404 }
    );
  }

  if (d.action === "EQUIP") {
    const isStaff = guard.user.role !== "STUDENT";
    const [user, owned] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: guard.user.id },
        select: { gender: true, equippedCharacter: true },
      }),
      isStaff || item.priceCoins === 0
        ? Promise.resolve({ id: "free" })
        : prisma.userAvatarPurchase.findUnique({
            where: {
              userId_itemId: { userId: guard.user.id, itemId: item.key },
            },
            select: { id: true },
          }),
    ]);

    if (!owned) {
      return NextResponse.json(
        { error: "Bạn chưa mở khóa vật phẩm này bằng Xu Chăm." },
        { status: 400 }
      );
    }

    const cur = normalizeEquippedCharacter(user.equippedCharacter, user.gender);
    const nextEq: EquippedCharacter = {
      ...cur,
      [item.slot]: item.key,
    };

    await prisma.user.update({
      where: { id: guard.user.id },
      data: {
        equippedCharacter: nextEq as unknown as Prisma.InputJsonValue,
      },
    });

    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã trang bị "${item.name}".`,
    });
  }

  // BUY bằng Xu Chăm (100% điểm ảo từ Điểm Chăm; GV/Admin mở khóa miễn phí)
  if (guard.user.role !== "STUDENT") {
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: guard.user.id },
      select: { gender: true, equippedCharacter: true },
    });
    const cur = normalizeEquippedCharacter(u.equippedCharacter, u.gender);
    const nextEq: EquippedCharacter = { ...cur, [item.slot]: item.key };
    await prisma.user.update({
      where: { id: guard.user.id },
      data: { equippedCharacter: nextEq as unknown as Prisma.InputJsonValue },
    });
    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã mở khóa miễn phí & trang bị "${item.name}"!`,
    });
  }

  try {
    const buyOutcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.userAvatarPurchase.findUnique({
        where: {
          userId_itemId: { userId: guard.user.id, itemId: item.key },
        },
        select: { id: true },
      });
      if (item.priceCoins === 0 || existing) {
        return { alreadyOwned: true };
      }

      const [userRow, earnedAgg] = await Promise.all([
        tx.user.findUniqueOrThrow({
          where: { id: guard.user.id },
          select: {
            gender: true,
            spentVirtualCoins: true,
            equippedCharacter: true,
          },
        }),
        tx.diligenceLog.aggregate({
          where: { userId: guard.user.id },
          _sum: { points: true },
        }),
      ]);

      const totalEarned = earnedAgg._sum.points ?? 0;
      const available = totalEarned - userRow.spentVirtualCoins;
      if (available < item.priceCoins) {
        throw new Error(`INSUFFICIENT_COINS:${available}:${item.priceCoins}`);
      }

      const cur = normalizeEquippedCharacter(
        userRow.equippedCharacter,
        userRow.gender
      );
      const nextEq: EquippedCharacter = {
        ...cur,
        [item.slot]: item.key,
      };

      const maxSpendableBeforePurchase = totalEarned - item.priceCoins;
      if (maxSpendableBeforePurchase < 0) {
        throw new Error(`INSUFFICIENT_COINS:${available}:${item.priceCoins}`);
      }

      const debit = await tx.user.updateMany({
        where: {
          id: guard.user.id,
          spentVirtualCoins: { lte: maxSpendableBeforePurchase },
        },
        data: {
          spentVirtualCoins: { increment: item.priceCoins },
          equippedCharacter: nextEq as unknown as Prisma.InputJsonValue,
        },
      });
      if (debit.count === 0) {
        throw new Error(`INSUFFICIENT_COINS:${available}:${item.priceCoins}`);
      }

      await tx.userAvatarPurchase.create({
        data: {
          userId: guard.user.id,
          itemId: item.key,
          pricePaid: item.priceCoins,
        },
      });

      return { alreadyOwned: false };
    });

    if (buyOutcome.alreadyOwned) {
      return NextResponse.json(
        { error: "Bạn đã sở hữu vật phẩm này rồi." },
        { status: 400 }
      );
    }

    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "BUY_AVATAR_ITEM",
      detail: `Đổi ${item.priceCoins} Xu Chăm lấy "${item.name}" (${item.key})`,
      ipAddress: extractClientIp(request),
    });

    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã đổi ${item.priceCoins} Xu Chăm để nhận "${item.name}" và mặc ngay!`,
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("INSUFFICIENT_COINS:")) {
      const [, avail, need] = err.message.split(":");
      return NextResponse.json(
        {
          error: `Chưa đủ Xu Chăm! Hiện có ${avail} Xu, cần ${need} Xu (hãy làm bài / ôn thẻ / Mini Test để tích thêm Điểm Chăm).`,
        },
        { status: 400 }
      );
    }
    throw err;
  }
}
