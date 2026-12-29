import { NextResponse } from "next/server";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageLearningResource } from "@/lib/learning-resources/access";
import { readUploadedSourceFile, StorageUploadError } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageLearningResource({
    userId: guard.user.id,
    role: guard.user.role,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải file gốc của tài liệu này." },
      { status: 403 }
    );
  }

  try {
    const buffer = await readUploadedSourceFile(access.resource.sourceFileKey);
    const filename = access.resource.sourceFileName || "tai-lieu-goc";
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          access.resource.sourceMimeType || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          filename
        )}`,
      },
    });
  } catch (err) {
    console.error("Download learning resource error:", err);
    if (err instanceof StorageUploadError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.code },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Không thể đọc lại file gốc trên kho lưu trữ." },
      { status: 404 }
    );
  }
}
