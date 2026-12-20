import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Chưa đăng nhập." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  const {
    spentVirtualCoins: _spent,
    premiumBonusCoins: _premBonus,
    adminBonusCoins: _adminBonus,
    ...publicUser
  } = user;
  void _spent;
  void _premBonus;
  void _adminBonus;
  return NextResponse.json(
    { user: publicUser },
    { headers: { "Cache-Control": "no-store" } }
  );
}
