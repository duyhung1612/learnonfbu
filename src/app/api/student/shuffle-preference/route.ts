import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";

const prefSchema = z.object({
  preferredShuffleQuestions: z.boolean(),
  preferredShuffleChoices: z.boolean(),
});

export async function PATCH(request: Request) {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  if (!guard.user.isPremium) {
    return NextResponse.json(
      { error: "Bạn không có quyền sử dụng tính năng này." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = prefSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Cài đặt chế độ tráo yêu thích không hợp lệ." },
      { status: 400 }
    );
  }

  const updated = await prisma.user.update({
    where: { id: guard.user.id },
    data: {
      preferredShuffleQuestions: parsed.data.preferredShuffleQuestions,
      preferredShuffleChoices: parsed.data.preferredShuffleChoices,
    },
    select: {
      preferredShuffleQuestions: true,
      preferredShuffleChoices: true,
    },
  });

  return NextResponse.json({
    ok: true,
    ...updated,
    message: "Đã lưu chế độ tráo yêu thích cho các lượt làm bài sau!",
  });
}

