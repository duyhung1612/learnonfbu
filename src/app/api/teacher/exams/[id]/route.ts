import { NextResponse } from "next/server";
import { DisplayMode, ExamStatus, RevealMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";

const updateExamSchema = z.object({
  title: z.string().trim().min(2).optional(),
  subject: z.string().trim().min(1).optional(),
  description: z.string().nullable().optional(),
  durationMinutes: z.number().int().min(1).max(300).optional(),
  maxAttempts: z.number().int().min(1).max(50).optional(),
  displayMode: z.nativeEnum(DisplayMode).optional(),
  revealMode: z.nativeEnum(RevealMode).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleChoices: z.boolean().optional(),
  openAt: z.string().nullable().optional(),
  closeAt: z.string().nullable().optional(),
  status: z.nativeEnum(ExamStatus).optional(),
  allowedClassIds: z.array(z.string()).optional(),
  allowedStudentIds: z.array(z.string()).optional(),
  questions: z
    .array(
      z.object({
        content: z.string().trim().min(1),
        explanation: z.string().optional().default(""),
        correctOption: z.enum(["A", "B", "C", "D"]),
        choices: z
          .array(
            z.object({
              label: z.enum(["A", "B", "C", "D"]),
              content: z.string().trim().min(1),
            })
          )
          .min(2)
          .max(4),
      })
    )
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId: id,
  });
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem bài kiểm tra này." },
      { status: 403 }
    );
  }

  const exam = await prisma.exam.findUnique({
    where: { id },
    include: {
      allowedClasses: {
        include: { class: { select: { id: true, code: true, name: true } } },
      },
      allowedStudents: {
        include: { student: { select: { id: true, fullName: true, username: true } } },
      },
      questions: {
        orderBy: { orderIndex: "asc" },
        include: {
          choices: { orderBy: { orderIndex: "asc" } },
        },
      },
      _count: { select: { attempts: true } },
    },
  });

  if (!exam) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }

  return NextResponse.json({ exam, canEdit: access.canEdit });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId: id,
  });
  if (!access.allowed || !access.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền chỉnh sửa bài kiểm tra này." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateExamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const existing = await prisma.exam.findUnique({
    where: { id },
    include: {
      allowedClasses: true,
      allowedStudents: true,
      _count: { select: { attempts: true } },
    },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }

  if (d.questions && existing._count.attempts > 0) {
    return NextResponse.json(
      {
        error:
          "Bài kiểm tra đã có học sinh làm bài, không thể thay thế toàn bộ danh sách câu hỏi để tránh sai lệch kết quả cũ. Bạn vẫn có thể sửa cài đặt hoặc nhân bản bài mới.",
      },
      { status: 400 }
    );
  }

  const nextClasses = d.allowedClassIds ?? existing.allowedClasses.map((c) => c.classId);
  const nextStudents = d.allowedStudentIds ?? existing.allowedStudents.map((s) => s.studentId);
  const nextStatus = d.status ?? existing.status;

  if (
    nextStatus === "PUBLISHED" &&
    nextClasses.length === 0 &&
    nextStudents.length === 0
  ) {
    return NextResponse.json(
      { error: "Bài kiểm tra xuất bản cần giao cho ít nhất 1 lớp hoặc học sinh." },
      { status: 400 }
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (d.allowedClassIds) {
      await tx.examClass.deleteMany({ where: { examId: id } });
      if (d.allowedClassIds.length > 0) {
        await tx.examClass.createMany({
          data: Array.from(new Set(d.allowedClassIds)).map((classId) => ({
            examId: id,
            classId,
          })),
        });
      }
    }

    if (d.allowedStudentIds) {
      await tx.examStudent.deleteMany({ where: { examId: id } });
      if (d.allowedStudentIds.length > 0) {
        await tx.examStudent.createMany({
          data: Array.from(new Set(d.allowedStudentIds)).map((studentId) => ({
            examId: id,
            studentId,
          })),
        });
      }
    }

    if (d.questions) {
      await tx.question.deleteMany({ where: { examId: id } });
      for (let i = 0; i < d.questions.length; i++) {
        const q = d.questions[i];
        await tx.question.create({
          data: {
            examId: id,
            orderIndex: i + 1,
            content: q.content,
            explanation: q.explanation?.trim() || null,
            correctOptionLabel: q.correctOption,
            choices: {
              create: q.choices.map((c, cIdx) => ({
                label: c.label,
                content: c.content,
                isCorrect: c.label === q.correctOption,
                orderIndex: cIdx,
              })),
            },
          },
        });
      }
    }

    return tx.exam.update({
      where: { id },
      data: {
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.subject !== undefined ? { subject: d.subject } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.durationMinutes !== undefined ? { durationMinutes: d.durationMinutes } : {}),
        ...(d.maxAttempts !== undefined ? { maxAttempts: d.maxAttempts } : {}),
        ...(d.displayMode !== undefined ? { displayMode: d.displayMode } : {}),
        ...(d.revealMode !== undefined ? { revealMode: d.revealMode } : {}),
        ...(d.shuffleQuestions !== undefined ? { shuffleQuestions: d.shuffleQuestions } : {}),
        ...(d.shuffleChoices !== undefined ? { shuffleChoices: d.shuffleChoices } : {}),
        ...(d.openAt !== undefined ? { openAt: d.openAt ? new Date(d.openAt) : null } : {}),
        ...(d.closeAt !== undefined ? { closeAt: d.closeAt ? new Date(d.closeAt) : null } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
      },
    });
  });

  return NextResponse.json({ exam: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId: id,
  });
  if (!access.allowed || !access.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền xóa bài kiểm tra này." },
      { status: 403 }
    );
  }

  await prisma.exam.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
