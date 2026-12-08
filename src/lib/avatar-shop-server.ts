import { prisma } from "@/lib/db/prisma";
import {
  AVATAR_SHOP_CATALOG,
  normalizeEquippedCharacter,
} from "@/lib/avatar-shop";

/**
 * Tải trạng thái Xu Chăm, vật phẩm đã mở khóa và trang bị nhân vật hiện tại của người dùng.
 * Tách khỏi App Router `route.ts` để tuân thủ quy chuẩn Next.js Route Handler exports.
 */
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
