import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { readUploadedSourceFile, StorageUploadError } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { examId } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId,
  });
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải file gốc của bài kiểm tra này." },
      { status: 403 }
    );
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { sourceFileKey: true, sourceFileName: true },
  });

  if (!exam?.sourceFileKey) {
    return NextResponse.json(
      { error: "Bài kiểm tra này không có file tài liệu gốc đính kèm." },
      { status: 404 }
    );
  }

  try {
    const buffer = await readUploadedSourceFile(exam.sourceFileKey);
    const filename = exam.sourceFileName || "tai-lieu-goc";
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          filename
        )}`,
      },
    });
  } catch (err) {
    console.error("Download source file error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể đọc lại file tài liệu gốc." },
      { status: 404 }
    );
  }
}
