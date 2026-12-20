import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  // Chỉ giảng viên trực tiếp tạo bài mới có quyền khôi phục bài từ thùng rác (Admin không can thiệp)
  const guard = await guardApi(["TEACHER"]);
  if (!guard.ok) {
    return NextResponse.json(
      { error: "Chỉ giảng viên tạo bài mới có quyền khôi phục bài kiểm tra của mình." },
      { status: guard.response.status }
    );
  }

  const { id } = await context.params;
  const exam = await prisma.exam.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      shareCode: true,
      status: true,
      creatorId: true,
      deletedAt: true,
    },
  });

  if (!exam) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }

  if (exam.creatorId !== guard.user.id) {
    return NextResponse.json(
      { error: "Chỉ giảng viên tạo bài mới có quyền khôi phục bài kiểm tra này." },
      { status: 403 }
    );
  }

  if (!exam.deletedAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra này chưa bị xóa vào thùng rác." },
      { status: 400 }
    );
  }

  // Giữ nguyên trạng thái xuất bản / lớp giao / danh sách câu hỏi và điểm cũ của sinh viên khi khôi phục
  const restored = await prisma.exam.update({
    where: { id },
    data: {
      deletedAt: null,
      deletedById: null,
    },
    select: {
      id: true,
      title: true,
      status: true,
      shareCode: true,
    },
  });

  if (restored.status !== "DRAFT") {
    revalidateCacheTagsNow(
      CACHE_TAGS.homePublic,
      CACHE_TAGS.classes,
      CACHE_TAGS.peerStats,
      CACHE_TAGS.examMeta
    );
  }
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    examId: restored.id,
    action: "EXAM_RESTORE_FROM_TRASH",
    detail: `Khôi phục bài "${restored.title}" (${restored.shareCode}) từ thùng rác về trạng thái ${restored.status}.`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({ ok: true, exam: restored });
}
