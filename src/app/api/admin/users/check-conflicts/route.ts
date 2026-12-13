import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { findUserCreationConflicts } from "@/lib/admin-user-create";

const checkSchema = z.object({
  username: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = checkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: true, conflicts: [] },
      { status: 200 }
    );
  }

  try {
    const conflicts = await findUserCreationConflicts(prisma, {
      username: parsed.data.username,
      email: parsed.data.email,
      phone: parsed.data.phone,
    });
    return NextResponse.json({
      ok: conflicts.length === 0,
      conflicts,
    });
  } catch (err) {
    console.error("Check user conflicts error:", err);
    return NextResponse.json(
      { error: "Không thể kiểm tra trùng dữ liệu lúc này." },
      { status: 500 }
    );
  }
}
