import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApiLite } from "@/lib/auth/api-guard";
import {
  canStudentAccessLearningResource,
  canTeacherManageLearningResource,
} from "@/lib/learning-resources/access";
import { readUploadedSourceFile, StorageUploadError } from "@/lib/storage";

const SAFE_SLIDE_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

function resolveSlideImageContentType(
  fileName: string,
  mimeType: string | null
): string {
  const clean = (mimeType || "").trim().toLowerCase();
  if (SAFE_SLIDE_IMAGE_MIMES.has(clean)) return clean;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; assetId: string }> }
) {
  const guard = await guardApiLite(["STUDENT", "TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: resourceId, assetId } = await context.params;
  if (!resourceId || !assetId || assetId.length > 100) {
    return NextResponse.json(
      { error: "Thiếu thông tin ảnh minh họa slide." },
      { status: 400 }
    );
  }

  if (guard.user.role === "STUDENT") {
    const access = await canStudentAccessLearningResource({
      studentId: guard.user.id,
      resourceId,
    });
    if (!access.allowed) {
      return NextResponse.json(
        { error: access.reason || "Bạn không có quyền xem tài liệu này." },
        { status: access.statusCode || 403 }
      );
    }
  } else {
    const access = await canTeacherManageLearningResource({
      userId: guard.user.id,
      role: guard.user.role,
      resourceId,
    });
    if (!access.allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền xem tài liệu này." },
        { status: 403 }
      );
    }
  }

  // Ràng buộc chặt assetId thuộc đúng LearningResource hiện tại (chống IDOR chéo bài/chéo lớp)
  const asset = await prisma.driveFileRecord.findFirst({
    where: {
      id: assetId,
      entityType: "SLIDE_IMAGE",
      entityId: resourceId,
      partition: "slide-images",
    },
    select: {
      fileName: true,
      mimeType: true,
      storageKey: true,
    },
  });

  if (!asset) {
    return NextResponse.json(
      { error: "Không tìm thấy hình minh họa slide." },
      { status: 404 }
    );
  }

  try {
    const buffer = await readUploadedSourceFile(asset.storageKey);
    const contentType = resolveSlideImageContentType(
      asset.fileName,
      asset.mimeType
    );
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Content-Length": String(buffer.length),
        // Cache cục bộ trên trình duyệt sinh viên 5 phút để chuyển qua lại giữa các slide không gọi lặp API
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  } catch (err) {
    console.error("Read slide image error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode || 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể tải hình minh họa slide từ kho lưu trữ." },
      { status: 502 }
    );
  }
}
