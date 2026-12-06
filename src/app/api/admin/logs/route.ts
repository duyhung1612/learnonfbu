import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const action = searchParams.get("action")?.trim() || "";

  const logs = await prisma.accessLog.findMany({
    where: {
      ...(q
        ? {
            OR: [
              { username: { contains: q, mode: "insensitive" } },
              { detail: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(action ? { action } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      user: { select: { fullName: true, role: true } },
      exam: { select: { title: true, shareCode: true } },
    },
  });

  return NextResponse.json({ logs });
}
