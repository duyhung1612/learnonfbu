import { NextResponse } from "next/server";
import { buildUnauthorizedResponse } from "@/lib/auth/api-guard";
import { getCurrentUserWithStatus } from "@/lib/auth/session";

export async function GET() {
  const check = await getCurrentUserWithStatus();
  if (!check.user) {
    return buildUnauthorizedResponse(check);
  }
  const {
    spentVirtualCoins: _spent,
    premiumBonusCoins: _premBonus,
    adminBonusCoins: _adminBonus,
    ...publicUser
  } = check.user;
  void _spent;
  void _premBonus;
  void _adminBonus;
  return NextResponse.json(
    { user: publicUser },
    { headers: { "Cache-Control": "no-store" } }
  );
}
