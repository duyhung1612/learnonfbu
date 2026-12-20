import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import {
  isPresetExamCoverUrl,
  parseExamCoverDataUri,
  resolveExamCoverUrl,
} from "@/lib/exam-cover";

export async function GET(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const { examId } = await context.params;
  if (!examId || examId.length > 64) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: {
      id: true,
      title: true,
      subject: true,
      revealMode: true,
      isMiniTest: true,
      status: true,
      deletedAt: true,
      coverImageUrl: true,
    },
  });

  if (!exam || exam.deletedAt) {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (exam.status === "DRAFT") {
    const user = await getCurrentUser().catch(() => null);
    if (!user || (user.role !== "TEACHER" && user.role !== "ADMIN")) {
      return new NextResponse("Forbidden", {
        status: 403,
        headers: { "Cache-Control": "private, no-store" },
      });
    }
  }

  const isDraft = exam.status === "DRAFT";
  const parsed = parseExamCoverDataUri(exam.coverImageUrl);
  if (parsed) {
    return new NextResponse(new Uint8Array(parsed.buffer), {
      status: 200,
      headers: {
        "Content-Type": parsed.mimeType,
        "Cache-Control": isDraft
          ? "private, no-store"
          : "public, max-age=86400, s-maxage=43200, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const fallbackUrl = isPresetExamCoverUrl(exam.coverImageUrl)
    ? exam.coverImageUrl!.trim()
    : resolveExamCoverUrl({
        coverImageUrl: null,
        title: exam.title,
        subject: exam.subject,
        revealMode: exam.revealMode,
        isMiniTest: exam.isMiniTest,
      });

  return NextResponse.redirect(new URL(fallbackUrl, request.url), {
    status: 302,
    headers: {
      "Cache-Control": isDraft
        ? "private, no-store"
        : "public, max-age=3600, s-maxage=43200",
    },
  });
}
