import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { finalizeAttempt } from "@/lib/attempt-service";

export async function GET() {
  const guard = await guardApi(["STUDENT"]);
  if (!guard.ok) return guard.response;

  const attempts = await prisma.attempt.findMany({
    where: { studentId: guard.user.id },
    orderBy: { startedAt: "desc" },
    include: {
      exam: {
        select: {
          id: true,
          title: true,
          subject: true,
          revealMode: true,
        },
      },
    },
  });

  const now = new Date();
  const normalized = await Promise.all(
    attempts.map(async (att) => {
      if (att.status === "IN_PROGRESS" && now >= att.expiresAt) {
        const fin = await finalizeAttempt(att.id, "AUTO_SUBMITTED");
        return fin ? { ...att, ...fin } : att;
      }
      return att;
    })
  );

  return NextResponse.json({ attempts: normalized });
}
