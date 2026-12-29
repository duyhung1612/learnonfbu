import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { isAttemptHardExpired } from "@/lib/grading";
import {
  createSignedStorageReadUrl,
  hasStorageObjectPrefix,
  parseAndValidateStorageKey,
  readUploadedSourceFile,
  StorageUploadError,
  streamDriveAudioFile,
} from "@/lib/storage";

const SAFE_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
]);

function guessAudioContentType(fileName: string | null, savedMime: string | null): string {
  const cleanMime = (savedMime || "").trim().toLowerCase();
  if (cleanMime && SAFE_AUDIO_MIME_TYPES.has(cleanMime)) {
    return cleanMime;
  }
  const lower = (fileName || "").toLowerCase();
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  return "audio/mpeg";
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

  let fileKey = "";
  let fileName: string | null = null;
  let mimeType: string | null = null;

  if (attemptId && questionId) {
    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        examId: true,
        status: true,
        startedAt: true,
        expiresAt: true,
        deletedAt: true,
        exam: { select: { deletedAt: true } },
      },
    });
    if (!attempt) {
      return NextResponse.json({ error: "Không tìm thấy lượt làm bài." }, { status: 404 });
    }

    if (user.role === "STUDENT") {
      if (attempt.deletedAt) {
        return NextResponse.json({ error: "Không tìm thấy lượt làm bài." }, { status: 404 });
      }
      if (attempt.studentId !== user.id) {
        return NextResponse.json({ error: "Không có quyền truy cập." }, { status: 403 });
      }
      if (attempt.exam.deletedAt) {
        return NextResponse.json(
          { error: "Bài kiểm tra này đã bị xóa hoặc thu hồi." },
          { status: 403 }
        );
      }
      if (
        attempt.status !== "IN_PROGRESS" ||
        isAttemptHardExpired(attempt)
      ) {
        return NextResponse.json(
          {
            error:
              "Lượt làm bài đã kết thúc hoặc hết giờ, không thể tải lại tệp âm thanh.",
          },
          { status: 403 }
        );
      }
    } else {
      const access = await canTeacherManageExam({
        userId: user.id,
        role: user.role,
        examId: attempt.examId,
      });
      if (!access.allowed) {
        return NextResponse.json({ error: "Không có quyền truy cập." }, { status: 403 });
      }
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, examId: attempt.examId },
      select: {
        audioFileKey: true,
        audioFileName: true,
        audioMimeType: true,
      },
    });
    if (!question?.audioFileKey) {
      return NextResponse.json({ error: "Câu hỏi không có file nghe." }, { status: 404 });
    }

    if (user.role === "STUDENT") {
      const now = new Date();
      const activeGrant = await prisma.attemptAudioPlay.findFirst({
        where: {
          attemptId: attempt.id,
          audioKey: question.audioFileKey,
          questionKey: { in: [questionId, ""] },
          activePlayExpiresAt: { gt: now },
        },
        select: { id: true },
      });
      if (!activeGrant) {
        return NextResponse.json(
          {
            error:
              "Vui lòng nhấn nút Phát nghe trên màn hình làm bài (giới hạn 2 lượt nghe cho mỗi câu).",
          },
          { status: 403 }
        );
      }
    }

    fileKey = question.audioFileKey;
    fileName = question.audioFileName;
    mimeType = question.audioMimeType;
  } else if (examId && questionId) {
    if (user.role === "STUDENT") {
      return NextResponse.json({ error: "Không có quyền truy cập." }, { status: 403 });
    }
    const access = await canTeacherManageExam({
      userId: user.id,
      role: user.role,
      examId,
    });
    if (!access.allowed) {
      return NextResponse.json({ error: "Không có quyền truy cập." }, { status: 403 });
    }
    const question = await prisma.question.findFirst({
      where: { id: questionId, examId },
      select: {
        audioFileKey: true,
        audioFileName: true,
        audioMimeType: true,
      },
    });
    if (!question?.audioFileKey) {
      return NextResponse.json({ error: "Không tìm thấy file nghe." }, { status: 404 });
    }
    fileKey = question.audioFileKey;
    fileName = question.audioFileName;
    mimeType = question.audioMimeType;
  } else if (directKey) {
    if (user.role === "STUDENT") {
      return NextResponse.json({ error: "Không có quyền truy cập." }, { status: 403 });
    }
    if (!parseAndValidateStorageKey(directKey, ["audio"])) {
      return NextResponse.json({ error: "Khóa file nghe không hợp lệ." }, { status: 400 });
    }
    if (
      user.role !== "ADMIN" &&
      !hasStorageObjectPrefix(directKey, "audio", `${user.id}/`)
    ) {
      const owned = await prisma.question.findFirst({
        where: {
          audioFileKey: directKey,
          exam: {
            OR: [
              { creatorId: user.id },
              { collaborators: { some: { teacherId: user.id } } },
            ],
          },
        },
        select: { audioFileName: true, audioMimeType: true },
      });
      if (!owned) {
        return NextResponse.json({ error: "Không có quyền nghe thử file này." }, { status: 403 });
      }
      fileName = owned.audioFileName;
      mimeType = owned.audioMimeType;
    }
    fileKey = directKey;
  } else {
    return NextResponse.json({ error: "Thiếu thông tin file nghe." }, { status: 400 });
  }

  try {
    const contentType = guessAudioContentType(fileName || fileKey, mimeType);
    const rangeHeader = request.headers.get("range");
    const cacheHeader =
      user.role === "STUDENT"
        ? "private, no-store, no-cache, must-revalidate"
        : "private, max-age=300";

    // Với Google Drive, stream proxy trực tiếp kèm Range header (giới hạn 2 MB/chunk)
    // để không nạp cả file audio nhiều MB vào RAM Node và không lộ link/mã Drive
    if (fileKey.startsWith("gdrive://")) {
      const upstream = await streamDriveAudioFile(fileKey, rangeHeader);
      if (upstream) {
        if (upstream.status === 200 || upstream.status === 206) {
          const resHeaders: Record<string, string> = {
            "Content-Type": contentType,
            "Content-Disposition": "inline",
            "Accept-Ranges": "bytes",
            "Cache-Control": cacheHeader,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
          };
          const contentRange = upstream.headers.get("content-range");
          const contentLength = upstream.headers.get("content-length");
          if (contentRange) resHeaders["Content-Range"] = contentRange;
          if (contentLength) resHeaders["Content-Length"] = contentLength;
          return new NextResponse(upstream.body, {
            status: upstream.status,
            headers: resHeaders,
          });
        }
        if (upstream.status === 416) {
          const contentRange = upstream.headers.get("content-range");
          return new NextResponse(null, {
            status: 416,
            headers: contentRange ? { "Content-Range": contentRange } : undefined,
          });
        }
      }
    }

    // Với Supabase Storage cũ, stream proxy trực tiếp qua Signed URL kèm Range header
    // thay vì tải toàn bộ file audio vào RAM Node trên từng chunk 2MB
    if (fileKey.startsWith("supabase://")) {
      const signedUrl = await createSignedStorageReadUrl(fileKey, 60);
      if (signedUrl) {
        const upstreamHeaders: Record<string, string> = {};
        if (rangeHeader && rangeHeader.startsWith("bytes=")) {
          const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
          const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
          const MAX_STREAM_CHUNK_BYTES = 2 * 1024 * 1024;
          if (!Number.isNaN(start) && start >= 0) {
            const parsedEnd = rawEnd ? Number.parseInt(rawEnd, 10) : NaN;
            const cappedEnd = Number.isNaN(parsedEnd)
              ? start + MAX_STREAM_CHUNK_BYTES - 1
              : Math.min(parsedEnd, start + MAX_STREAM_CHUNK_BYTES - 1);
            if (cappedEnd >= start) {
              upstreamHeaders.Range = `bytes=${start}-${cappedEnd}`;
            }
          }
        }
        const upstream = await fetch(signedUrl, {
          headers: upstreamHeaders,
          cache: "no-store",
        });
        if (upstream.status === 200 || upstream.status === 206) {
          const resHeaders: Record<string, string> = {
            "Content-Type": contentType,
            "Content-Disposition": "inline",
            "Accept-Ranges": "bytes",
            "Cache-Control": cacheHeader,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
          };
          const contentRange = upstream.headers.get("content-range");
          const contentLength = upstream.headers.get("content-length");
          if (contentRange) resHeaders["Content-Range"] = contentRange;
          if (contentLength) resHeaders["Content-Length"] = contentLength;
          return new NextResponse(upstream.body, {
            status: upstream.status,
            headers: resHeaders,
          });
        }
        if (upstream.status === 416) {
          const contentRange = upstream.headers.get("content-range");
          return new NextResponse(null, {
            status: 416,
            headers: contentRange ? { "Content-Range": contentRange } : undefined,
          });
        }
      }
    }

    const buffer = await readUploadedSourceFile(fileKey);
    const totalLength = buffer.length;

    if (rangeHeader && rangeHeader.startsWith("bytes=")) {
      const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const requestedEnd = rawEnd
        ? Math.min(Number.parseInt(rawEnd, 10), totalLength - 1)
        : totalLength - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(requestedEnd) ||
        start < 0 ||
        start >= totalLength ||
        requestedEnd < start
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalLength}` },
        });
      }

      // Giới hạn tối đa 2 MB mỗi chunk Range 206 để tương thích trần payload Vercel Functions
      const MAX_STREAM_CHUNK_BYTES = 2 * 1024 * 1024;
      const end = Math.min(requestedEnd, start + MAX_STREAM_CHUNK_BYTES - 1);
      const chunk = buffer.subarray(start, end + 1);
      return new NextResponse(new Uint8Array(chunk), {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": "inline",
          "Content-Range": `bytes ${start}-${end}/${totalLength}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunk.length),
          "Cache-Control": cacheHeader,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'",
        },
      });
    }

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const CHUNK_SIZE = 64 * 1024;
        for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
          controller.enqueue(
            new Uint8Array(
              buffer.subarray(offset, Math.min(offset + CHUNK_SIZE, buffer.length))
            )
          );
        }
        controller.close();
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Accept-Ranges": "bytes",
        "Content-Length": String(totalLength),
        "Cache-Control": cacheHeader,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  } catch (err) {
    console.error("Stream audio error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể đọc dữ liệu âm thanh." },
      { status: 404 }
    );
  }
}
