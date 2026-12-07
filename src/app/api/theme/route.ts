import { NextResponse } from "next/server";
import { getAppSettings } from "@/lib/app-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getAppSettings();
  return NextResponse.json(
    { christmasThemeEnabled: settings.christmasThemeEnabled },
    { headers: { "Cache-Control": "no-store" } }
  );
}
