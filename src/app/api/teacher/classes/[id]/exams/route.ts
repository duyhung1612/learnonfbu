import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canUserManageClass } from "@/lib/class-service";
import { canTeacherManageExam } from "@/lib/exam-access";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

const classExamBodySchema = z.object({
  examId: z.string().min(1, "Vui lòng chọn bài tập / đề kiểm tra."),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = classExamBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const { examId } = parsed.data;
  const [cls, exam, access] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, code: true, teacherId: true },
    }),
    prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        title: true,
        subject: true,
        shareCode: true,
        status: true,
        revealMode: true,
        displayMode: true,
        durationMinutes: true,
        maxAttempts: true,
        openAt: true,
        closeAt: true,
        createdAt: true,
        deletedAt: true,
        creator: { select: { id: true, fullName: true, username: true } },
        _count: {
          select: {
            questions: true,
            attempts: {
              where: {
                deletedAt: null,
                student: {
                  isTestAccount: false,
                  enrollments: { some: { classId } },
                },
              },
            },
          },
        },
      },
    }),
    canTeacherManageExam({
      userId: guard.user.id,
      role: guard.user.role,
      examId,
    }),
  ]);

  if (!cls) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần." },
      { status: 404 }
    );
  }
  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được quản lý bài giao cho lớp mình phụ trách." },
      { status: 403 }
    );
  }
  if (!exam || exam.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập hoặc bài đã nằm trong thùng rác." },
      { status: 404 }
    );
  }
  if (!access.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền giao bài kiểm tra này cho lớp." },
      { status: 403 }
    );
  }

  await prisma.examClass.upsert({
    where: { examId_classId: { examId, classId } },
    update: {},
    create: { examId, classId },
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.homePublic,
    CACHE_TAGS.peerStats
  );
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_ASSIGN_EXAM_CLASS",
    detail: `Giao bài "${exam.title}" (${exam.shareCode}) cho lớp ${cls.code}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      shareCode: exam.shareCode,
      status: exam.status,
      revealMode: exam.revealMode,
      displayMode: exam.displayMode,
      durationMinutes: exam.durationMinutes,
      maxAttempts: exam.maxAttempts,
      openAt: exam.openAt ? exam.openAt.toISOString() : null,
      closeAt: exam.closeAt ? exam.closeAt.toISOString() : null,
      createdAt: exam.createdAt.toISOString(),
      questionCount: exam._count.questions,
      attemptCount: exam._count.attempts,
      creator: exam.creator,
      canOpen: true,
      canEdit: true,
    },
    message: `Đã giao bài "${exam.title}" cho lớp ${cls.code}.`,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: classId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = classExamBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const { examId } = parsed.data;
  const [cls, exam, access] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      select: { id: true, code: true, teacherId: true },
    }),
    prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, title: true, shareCode: true },
    }),
    canTeacherManageExam({
      userId: guard.user.id,
      role: guard.user.role,
      examId,
    }),
  ]);

  if (!cls) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học phần." },
      { status: 404 }
    );
  }
  if (!canUserManageClass(guard.user, cls)) {
    return NextResponse.json(
      { error: "Bạn chỉ được gỡ bài giao khỏi lớp mình phụ trách." },
      { status: 403 }
    );
  }
  if (!exam) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }
  if (!access.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền gỡ bài kiểm tra này khỏi lớp." },
      { status: 403 }
    );
  }

  await prisma.examClass.deleteMany({
    where: { examId, classId },
  });

  revalidateCacheTagsNow(
    CACHE_TAGS.classes,
    CACHE_TAGS.homePublic,
    CACHE_TAGS.peerStats
  );
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "TEACHER_UNASSIGN_EXAM_CLASS",
    detail: `Gỡ bài "${exam.title}" (${exam.shareCode}) khỏi lớp ${cls.code}`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    removedExamId: examId,
    message: `Đã gỡ bài "${exam.title}" khỏi lớp ${cls.code}.`,
  });
}
