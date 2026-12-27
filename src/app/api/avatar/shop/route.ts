import { NextResponse } from "next/server";
import { Gender, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  AVATAR_ITEM_BY_KEY,
  AVATAR_SEASON_META,
  calculateAvatarShopCoins,
  EquippedCharacter,
  getDefaultEquippedCharacter,
  isSeasonActive,
  normalizeEquippedCharacter,
} from "@/lib/avatar-shop";
import { getAppSettings } from "@/lib/app-settings";
import { isEffectivePremium } from "@/lib/account-lifecycle";
import {
  buildAvatarShopState,
  computeUserMilestones,
} from "@/lib/avatar-shop-server";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeLocalMemoryRateLimit,
} from "@/lib/rate-limit";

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

function revalidateAvatarDisplays() {
  // Không xóa cache Bảng Phong Thần (6h) / Trang chủ (12h) mỗi lần sinh viên mua/đổi đồ cá nhân
  // để tránh quá tải CPU khi nhiều tài khoản cùng thử đồ. UI cá nhân đã cập nhật ngay từ response.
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

  const burst = consumeLocalMemoryRateLimit({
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
    revalidateAvatarDisplays();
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
    const isStarterFree =
      Boolean(item.isDefault) ||
      (item.priceCoins === 0 && !item.milestone && !item.premiumOnly);

    const [appSettings, user, owned, earnedAgg] = await Promise.all([
      getAppSettings().catch(() => null),
      prisma.user.findUniqueOrThrow({
        where: { id: guard.user.id },
        select: {
          isPremium: true,
          premiumExpiresAt: true,
          gender: true,
          equippedCharacter: true,
          currentStreak: true,
          longestStreak: true,
        },
      }),
      isStaff || isStarterFree
        ? Promise.resolve({ id: "free" })
        : prisma.userAvatarPurchase.findUnique({
            where: {
              userId_itemId: { userId: guard.user.id, itemId: item.key },
            },
            select: { id: true },
          }),
      !isStaff && item.milestone
        ? prisma.diligenceLog.aggregate({
            where: { userId: guard.user.id },
            _sum: { points: true },
          })
        : Promise.resolve(null),
    ]);
    const effectiveIsPremium = isEffectivePremium(
      user,
      Boolean(appSettings?.premiumEnabled)
    );

    let milestoneUnlocked = false;
    if (!isStaff && item.premiumOnly && !effectiveIsPremium) {
      return NextResponse.json(
        {
          error: `Vật phẩm "${item.name}" chỉ dành cho tài khoản ★ Premium. Vật phẩm đã đổi vẫn được giữ nguyên và sẽ dùng lại được khi bật lại Premium.`,
        },
        { status: 403 }
      );
    }

    if (!isStaff && item.milestone && !owned) {
      const milestones = await computeUserMilestones({
        userId: guard.user.id,
        currentStreak: user.currentStreak,
        longestStreak: user.longestStreak,
        totalEarnedCoins: earnedAgg?._sum.points ?? 0,
      });
      const m = milestones[item.milestone];
      if (!m?.achieved) {
        return NextResponse.json(
          {
            error: `Vật phẩm cực hiếm chưa mở khóa! Điều kiện: ${m.label} (hiện đạt ${m.current}/${m.target} ${m.unit}).`,
          },
          { status: 400 }
        );
      }
      milestoneUnlocked = true;
    }

    if (!owned && !milestoneUnlocked) {
      if (item.premiumOnly && !effectiveIsPremium) {
        return NextResponse.json(
          {
            error: `Vật phẩm "${item.name}" chỉ dành cho tài khoản ★ Premium.`,
          },
          { status: 403 }
        );
      }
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

    revalidateAvatarDisplays();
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
    revalidateAvatarDisplays();
    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã mở khóa miễn phí & trang bị "${item.name}"!`,
    });
  }

  // Vật phẩm chỉ dành cho tài khoản Premium (sinh viên thường chỉ được xem, không được đổi)
  if (item.premiumOnly) {
    const [appSettings, buyer] = await Promise.all([
      getAppSettings().catch(() => null),
      prisma.user.findUniqueOrThrow({
        where: { id: guard.user.id },
        select: { isPremium: true, premiumExpiresAt: true },
      }),
    ]);
    if (!isEffectivePremium(buyer, Boolean(appSettings?.premiumEnabled))) {
      return NextResponse.json(
        {
          error: `Vật phẩm "${item.name}" chỉ dành cho tài khoản ★ Premium (đổi bằng Xu Chăm).`,
        },
        { status: 403 }
      );
    }
  }

  // Vật phẩm cực hiếm mở khóa theo mốc học tập (0 Xu, không cần mua bằng tiền)
  if (item.milestone) {
    const [u, earnedAgg] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: guard.user.id },
        select: {
          gender: true,
          equippedCharacter: true,
          currentStreak: true,
          longestStreak: true,
        },
      }),
      prisma.diligenceLog.aggregate({
        where: { userId: guard.user.id },
        _sum: { points: true },
      }),
    ]);

    const milestones = await computeUserMilestones({
      userId: guard.user.id,
      currentStreak: u.currentStreak,
      longestStreak: u.longestStreak,
      totalEarnedCoins: earnedAgg._sum.points ?? 0,
    });
    const m = milestones[item.milestone];
    if (!m?.achieved) {
      return NextResponse.json(
        {
          error: `Chưa đạt mốc mở khóa "${item.name}"! Yêu cầu: ${m.label} (tiến độ hiện tại: ${m.current}/${m.target} ${m.unit}).`,
        },
        { status: 400 }
      );
    }

    const cur = normalizeEquippedCharacter(u.equippedCharacter, u.gender);
    const nextEq: EquippedCharacter = { ...cur, [item.slot]: item.key };
    await prisma.user.update({
      where: { id: guard.user.id },
      data: { equippedCharacter: nextEq as unknown as Prisma.InputJsonValue },
    });

    revalidateAvatarDisplays();
    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã nhận vật phẩm cực hiếm "${item.name}" và mặc ngay!`,
    });
  }

  // Vật phẩm giới hạn theo mùa: ngoài mùa thì khóa đổi mới (vật phẩm đã đổi từ trước vẫn mặc bình thường qua EQUIP)
  if (item.season && !isSeasonActive(item.season)) {
    const existingOwned = await prisma.userAvatarPurchase.findUnique({
      where: {
        userId_itemId: { userId: guard.user.id, itemId: item.key },
      },
      select: { id: true },
    });
    if (!existingOwned) {
      const seasonMeta = AVATAR_SEASON_META[item.season];
      return NextResponse.json(
        {
          error: `Vật phẩm "${item.name}" thuộc ${seasonMeta.label} (${seasonMeta.windowLabel}), hiện đang ngoài mùa nên đã khóa.`,
        },
        { status: 400 }
      );
    }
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

      const [appSettings, userRow, earnedAgg] = await Promise.all([
        getAppSettings().catch(() => null),
        tx.user.findUniqueOrThrow({
          where: { id: guard.user.id },
          select: {
            isPremium: true,
            premiumExpiresAt: true,
            gender: true,
            spentVirtualCoins: true,
            premiumBonusCoins: true,
            adminBonusCoins: true,
            equippedCharacter: true,
          },
        }),
        tx.diligenceLog.aggregate({
          where: { userId: guard.user.id },
          _sum: { points: true },
        }),
      ]);

      if (
        item.premiumOnly &&
        !isEffectivePremium(userRow, Boolean(appSettings?.premiumEnabled))
      ) {
        throw new Error(`PREMIUM_REQUIRED:${item.name}`);
      }

      const { totalEarnedCoins, availableCoins } = calculateAvatarShopCoins({
        earnedFromStudyCoins: earnedAgg._sum.points ?? 0,
        premiumBonusCoins: userRow.premiumBonusCoins,
        adminBonusCoins: userRow.adminBonusCoins,
        spentVirtualCoins: userRow.spentVirtualCoins,
      });
      if (availableCoins < item.priceCoins) {
        throw new Error(`INSUFFICIENT_COINS:${availableCoins}:${item.priceCoins}`);
      }

      const cur = normalizeEquippedCharacter(
        userRow.equippedCharacter,
        userRow.gender
      );
      const nextEq: EquippedCharacter = {
        ...cur,
        [item.slot]: item.key,
      };

      const maxSpendableBeforePurchase = totalEarnedCoins - item.priceCoins;
      if (maxSpendableBeforePurchase < 0) {
        throw new Error(`INSUFFICIENT_COINS:${availableCoins}:${item.priceCoins}`);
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
        throw new Error(`INSUFFICIENT_COINS:${availableCoins}:${item.priceCoins}`);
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
      ...extractClientIpInfo(request),
    });

    revalidateAvatarDisplays();
    const state = await buildAvatarShopState(guard.user.id);
    return NextResponse.json({
      ...state,
      message: `Đã đổi ${item.priceCoins} Xu Chăm để nhận "${item.name}" và mặc ngay!`,
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("PREMIUM_REQUIRED:")) {
      const itemName = err.message.slice("PREMIUM_REQUIRED:".length) || item.name;
      return NextResponse.json(
        {
          error: `Vật phẩm "${itemName}" chỉ dành cho tài khoản ★ Premium (đổi bằng Xu Chăm).`,
        },
        { status: 403 }
      );
    }
    if (err instanceof Error && err.message.startsWith("INSUFFICIENT_COINS:")) {
      const [, avail, need] = err.message.split(":");
      const missing = Math.max(0, Number(need) - Number(avail));
      return NextResponse.json(
        {
          error: `Chưa đủ Xu Chăm! Hiện có ${avail} Xu, cần ${need} Xu (còn thiếu ${missing} Xu — hãy làm bài, ôn thẻ hoặc Mini Test để tích thêm).`,
        },
        { status: 400 }
      );
    }
    throw err;
  }
}
