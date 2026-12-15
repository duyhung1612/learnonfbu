import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import {
  hasStorageObjectPrefix,
  parseAndValidateStorageKey,
  readUploadedSourceFile,
} from "@/lib/storage";

function guessImageContentType(
  fileName: string | null,
  savedMime: string | null
): string {
  const lower = (fileName || "").toLowerCase();
  if (savedMime === "image/png" || lower.endsWith(".png")) return "image/png";
  if (savedMime === "image/webp" || lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export async function GET(request: Request) {
  const guard = await guardApi(["ADMIN", "TEACHER", "STUDENT"]);
  if (!guard.ok) return guard.response;
  const user = guard.user;

  const { searchParams } = new URL(request.url);
  const directKey = searchParams.get("key")?.trim() || "";
  const examId = searchParams.get("examId")?.trim() || "";
  const attemptId = searchParams.get("attemptId")?.trim() || "";
  const questionId = searchParams.get("questionId")?.trim() || "";
  const reviewCardId = searchParams.get("reviewCardId")?.trim() || "";

  let fileKey = "";
  let fileName: string | null = null;
  let mimeType: string | null = null;
  let inProgressStudentAttempt = false;

  if (attemptId && questionId) {
    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { id: true, studentId: true, examId: true, status: true, deletedAt: true },
    });
    if (!attempt) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt làm bài." },
        { status: 404 }
      );
    }

    if (user.role === "STUDENT") {
      if (attempt.deletedAt) {
        return NextResponse.json(
          { error: "Không tìm thấy lượt làm bài." },
          { status: 404 }
        );
      }
      if (attempt.studentId !== user.id) {
        return NextResponse.json(
          { error: "Không có quyền truy cập." },
          { status: 403 }
        );
      }
      inProgressStudentAttempt = attempt.status === "IN_PROGRESS";
    } else {
      const access = await canTeacherManageExam({
        userId: user.id,
        role: user.role,
        examId: attempt.examId,
      });
      if (!access.allowed) {
        return NextResponse.json(
          { error: "Không có quyền truy cập." },
          { status: 403 }
        );
      }
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, examId: attempt.examId },
      select: {
        imageFileKey: true,
        imageFileName: true,
        imageMimeType: true,
      },
    });
    if (!question?.imageFileKey) {
      return NextResponse.json(
        { error: "Câu hỏi không có ảnh minh họa." },
        { status: 404 }
      );
    }

    fileKey = question.imageFileKey;
    fileName = question.imageFileName;
    mimeType = question.imageMimeType;
  } else if (reviewCardId && questionId) {
    const card = await prisma.reviewCard.findUnique({
      where: { id: reviewCardId },
      select: {
        userId: true,
        questionId: true,
        question: {
          select: {
            examId: true,
            imageFileKey: true,
            imageFileName: true,
            imageMimeType: true,
          },
        },
      },
    });
    if (!card || card.questionId !== questionId) {
      return NextResponse.json(
        { error: "Không tìm thấy thẻ ôn tập." },
        { status: 404 }
      );
    }
    if (user.role === "STUDENT" && card.userId !== user.id) {
      return NextResponse.json(
        { error: "Không có quyền truy cập." },
        { status: 403 }
      );
    }
    if (user.role === "TEACHER") {
      const access = await canTeacherManageExam({
        userId: user.id,
        role: user.role,
        examId: card.question.examId,
      });
      if (!access.allowed) {
        return NextResponse.json(
          { error: "Không có quyền truy cập." },
          { status: 403 }
        );
      }
    }
    if (!card.question.imageFileKey) {
      return NextResponse.json(
        { error: "Câu hỏi không có ảnh minh họa." },
        { status: 404 }
      );
    }
    fileKey = card.question.imageFileKey;
    fileName = card.question.imageFileName;
    mimeType = card.question.imageMimeType;
  } else if (examId && questionId) {
    if (user.role === "STUDENT") {
      return NextResponse.json(
        { error: "Không có quyền truy cập." },
        { status: 403 }
      );
    }
    const access = await canTeacherManageExam({
      userId: user.id,
      role: user.role,
      examId,
    });
    if (!access.allowed) {
      return NextResponse.json(
        { error: "Không có quyền truy cập." },
        { status: 403 }
      );
    }
    const question = await prisma.question.findFirst({
      where: { id: questionId, examId },
      select: {
        imageFileKey: true,
        imageFileName: true,
        imageMimeType: true,
      },
    });
    if (!question?.imageFileKey) {
      return NextResponse.json(
        { error: "Không tìm thấy ảnh câu hỏi." },
        { status: 404 }
      );
    }
    fileKey = question.imageFileKey;
    fileName = question.imageFileName;
    mimeType = question.imageMimeType;
  } else if (directKey) {
    if (user.role === "STUDENT") {
      return NextResponse.json(
        { error: "Không có quyền truy cập." },
        { status: 403 }
      );
    }
    if (!parseAndValidateStorageKey(directKey, ["question-images"])) {
      return NextResponse.json(
        { error: "Khóa ảnh câu hỏi không hợp lệ." },
        { status: 400 }
      );
    }
    if (
      user.role !== "ADMIN" &&
      !hasStorageObjectPrefix(directKey, "question-images", `${user.id}/`)
    ) {
      const owned = await prisma.question.findFirst({
        where: {
          imageFileKey: directKey,
          exam: {
            OR: [
              { creatorId: user.id },
              { collaborators: { some: { teacherId: user.id } } },
            ],
          },
        },
        select: { imageFileName: true, imageMimeType: true },
      });
      if (!owned) {
        return NextResponse.json(
          { error: "Không có quyền xem trước ảnh này." },
          { status: 403 }
        );
      }
      fileName = owned.imageFileName;
      mimeType = owned.imageMimeType;
    }
    fileKey = directKey;
  } else {
    return NextResponse.json(
      { error: "Thiếu thông tin ảnh câu hỏi." },
      { status: 400 }
    );
  }

  try {
    const buffer = await readUploadedSourceFile(fileKey);
    const contentType = guessImageContentType(fileName || fileKey, mimeType);
    const cacheHeader = inProgressStudentAttempt
      ? "private, no-store, no-cache, must-revalidate"
      : "private, max-age=300";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Content-Length": String(buffer.length),
        "Cache-Control": cacheHeader,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  } catch (err) {
    console.error("Stream question image error:", err);
    return NextResponse.json(
      { error: "Không thể đọc dữ liệu ảnh câu hỏi." },
      { status: 404 }
    );
  }
}
