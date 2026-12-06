import { NextResponse } from "next/server";
import { DisplayMode, ExamStatus, RevealMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { generateShareCode } from "@/lib/auth/password";
import { extractClientIp, recordAccessLog } from "@/lib/access-log";

const choiceInputSchema = z.object({
  label: z.enum(["A", "B", "C", "D"]),
  content: z.string().trim().min(1, "Nội dung lựa chọn không được để trống."),
});

const questionInputSchema = z.object({
  content: z.string().trim().min(1, "Nội dung câu hỏi không được để trống."),
  choices: z
    .array(choiceInputSchema)
    .min(2, "Mỗi câu hỏi cần ít nhất 2 lựa chọn.")
    .max(4, "Mỗi câu hỏi tối đa 4 lựa chọn."),
  correctOption: z.enum(["A", "B", "C", "D"]),
  explanation: z.string().optional().default(""),
});

const createExamSchema = z
  .object({
    title: z.string().trim().min(2, "Vui lòng nhập tên bài kiểm tra."),
    subject: z.string().trim().min(1).default("Tiếng Anh"),
    description: z.string().optional().default(""),
    durationMinutes: z.number().int().min(1).max(300).default(30),
    maxAttempts: z.number().int().min(1).max(50).default(1),
    displayMode: z.nativeEnum(DisplayMode).default(DisplayMode.ALL_IN_ONE),
    revealMode: z.nativeEnum(RevealMode).default(RevealMode.EXAM_AFTER_SUBMIT),
    shuffleQuestions: z.boolean().default(false),
    shuffleChoices: z.boolean().default(false),
    openAt: z.string().nullable().optional(),
    closeAt: z.string().nullable().optional(),
    status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED"),
    allowedClassIds: z.array(z.string()).default([]),
    allowedStudentIds: z.array(z.string()).default([]),
    sourceFileName: z.string().nullable().optional(),
    sourceFileType: z.string().nullable().optional(),
    sourceFileKey: z.string().nullable().optional(),
    sourceFileSize: z.number().int().nullable().optional(),
    questions: z
      .array(questionInputSchema)
      .min(1, "Bài kiểm tra cần có ít nhất 1 câu hỏi hợp lệ."),
  })
  .superRefine((data, ctx) => {
    data.questions.forEach((q, idx) => {
      const labels = q.choices.map((c) => c.label);
      if (!labels.includes(q.correctOption)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Câu ${idx + 1}: Đáp án đúng "${q.correctOption}" không khớp với các lựa chọn hiện có.`,
        });
      }
      if (new Set(labels).size !== labels.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Câu ${idx + 1}: Có ký tự lựa chọn bị trùng lặp.`,
        });
      }
    });

    if (
      data.status === "PUBLISHED" &&
      data.allowedClassIds.length === 0 &&
      data.allowedStudentIds.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Khi xuất bản bài kiểm tra, vui lòng chọn ít nhất 1 lớp hoặc học sinh được phép làm bài.",
      });
    }
  });

export async function GET() {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const isAdmin = guard.user.role === "ADMIN";
  const exams = await prisma.exam.findMany({
    where: isAdmin
      ? undefined
      : {
          OR: [
            { creatorId: guard.user.id },
            { collaborators: { some: { teacherId: guard.user.id } } },
          ],
        },
    orderBy: { createdAt: "desc" },
    include: {
      creator: { select: { id: true, fullName: true, username: true } },
      allowedClasses: {
        include: { class: { select: { id: true, code: true, name: true } } },
      },
      _count: { select: { questions: true, attempts: true } },
    },
  });

  return NextResponse.json({ exams });
}

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu bài kiểm tra không hợp lệ." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const openAt = d.openAt ? new Date(d.openAt) : null;
    const closeAt = d.closeAt ? new Date(d.closeAt) : null;
    if (openAt && closeAt && closeAt <= openAt) {
      return NextResponse.json(
        { error: "Thời gian đóng bài phải sau thời gian mở bài." },
        { status: 400 }
      );
    }

    // Tạo shareCode duy nhất
    let shareCode = generateShareCode(8);
    for (let i = 0; i < 5; i++) {
      const exists = await prisma.exam.findUnique({ where: { shareCode } });
      if (!exists) break;
      shareCode = generateShareCode(8);
    }

    const exam = await prisma.exam.create({
      data: {
        title: d.title,
        subject: d.subject,
        description: d.description || null,
        creatorId: guard.user.id,
        durationMinutes: d.durationMinutes,
        maxAttempts: d.maxAttempts,
        displayMode: d.displayMode,
        revealMode: d.revealMode,
        shuffleQuestions: d.shuffleQuestions,
        shuffleChoices: d.shuffleChoices,
        openAt,
        closeAt,
        status: d.status as ExamStatus,
        shareCode,
        sourceFileName: d.sourceFileName || null,
        sourceFileType: d.sourceFileType || null,
        sourceFileKey: d.sourceFileKey || null,
        sourceFileSize: d.sourceFileSize || null,
        allowedClasses: {
          create: Array.from(new Set(d.allowedClassIds)).map((classId) => ({
            classId,
          })),
        },
        allowedStudents: {
          create: Array.from(new Set(d.allowedStudentIds)).map((studentId) => ({
            studentId,
          })),
        },
        questions: {
          create: d.questions.map((q, idx) => ({
            orderIndex: idx + 1,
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
          })),
        },
      },
      include: {
        allowedClasses: {
          include: { class: { select: { id: true, code: true, name: true } } },
        },
        _count: { select: { questions: true } },
      },
    });

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: d.status === "PUBLISHED" ? "PUBLISH_EXAM" : "CREATE_DRAFT_EXAM",
      examId: exam.id,
      detail: `${d.status === "PUBLISHED" ? "Xuất bản" : "Lưu nháp"} bài "${exam.title}" (${d.questions.length} câu)`,
      ipAddress: extractClientIp(request),
    });

    return NextResponse.json({ exam }, { status: 201 });
  } catch (err) {
    console.error("Create exam error:", err);
    return NextResponse.json(
      { error: "Không thể lưu bài kiểm tra. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
