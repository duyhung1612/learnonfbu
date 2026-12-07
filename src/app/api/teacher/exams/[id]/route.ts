import { NextResponse } from "next/server";
import { DisplayMode, ExamStatus, RevealMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { deleteUploadedStorageFile } from "@/lib/storage";
import {
  buildQuestionCreateData,
  questionInputSchema,
  resolveValidatedSections,
  sectionInputSchema,
} from "@/lib/exam-payload";
import { ChoiceLabel, validateParsedQuestion } from "@/lib/parsers/types";

const updateExamSchema = z.object({
  title: z.string().trim().min(2).optional(),
  subject: z.string().trim().min(1).optional(),
  language: z.string().trim().min(1).optional(),
  description: z.string().nullable().optional(),
  durationMinutes: z.number().int().min(1).max(300).optional(),
  maxAttempts: z.number().int().min(1).max(50).optional(),
  displayMode: z.nativeEnum(DisplayMode).optional(),
  revealMode: z.nativeEnum(RevealMode).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleChoices: z.boolean().optional(),
  antiCheatMode: z.enum(["WARN_ONLY", "AUTO_SUBMIT_3", "OFF"]).optional(),
  blockCopyPaste: z.boolean().optional(),
  isMiniTest: z.boolean().optional(),
  expectedUpdatedAt: z.string().optional(),
  openAt: z.string().nullable().optional(),
  closeAt: z.string().nullable().optional(),
  status: z.nativeEnum(ExamStatus).optional(),
  allowedClassIds: z.array(z.string()).optional(),
  allowedStudentIds: z.array(z.string()).optional(),
  sections: z.array(sectionInputSchema).optional(),
  questions: z.array(questionInputSchema).min(1).optional(),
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
        include: {
          student: { select: { id: true, fullName: true, username: true } },
        },
      },
      sections: { orderBy: { orderIndex: "asc" } },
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
      {
        error:
          parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const existing = await prisma.exam.findUnique({
    where: { id },
    include: {
      allowedClasses: true,
      allowedStudents: true,
      sections: { orderBy: { orderIndex: "asc" } },
      questions: {
        orderBy: { orderIndex: "asc" },
        include: { choices: true },
      },
      _count: { select: { attempts: true } },
    },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }

  if (
    d.expectedUpdatedAt &&
    new Date(d.expectedUpdatedAt).getTime() !== existing.updatedAt.getTime()
  ) {
    return NextResponse.json(
      {
        error:
          "Đề kiểm tra này vừa được cập nhật ở một tab hoặc thiết bị khác. Vui lòng tải lại trang để lấy dữ liệu mới nhất trước khi lưu!",
        code: "EDIT_CONFLICT",
      },
      { status: 409 }
    );
  }

  if ((d.questions || d.sections) && existing._count.attempts > 0) {
    return NextResponse.json(
      {
        error:
          "Bài kiểm tra đã có học sinh làm bài, không thể thay đổi danh sách câu hỏi hoặc thang điểm phần để tránh sai lệch kết quả cũ. Bạn vẫn có thể sửa thông tin cơ bản hoặc nhân bản bài mới.",
      },
      { status: 400 }
    );
  }

  if (existing._count.attempts > 0) {
    const reqOpenAt =
      d.openAt !== undefined ? (d.openAt ? new Date(d.openAt).getTime() : null) : existing.openAt?.getTime() ?? null;
    const reqCloseAt =
      d.closeAt !== undefined ? (d.closeAt ? new Date(d.closeAt).getTime() : null) : existing.closeAt?.getTime() ?? null;
    const lockedSettingChanged =
      (d.durationMinutes !== undefined && d.durationMinutes !== existing.durationMinutes) ||
      (d.maxAttempts !== undefined && d.maxAttempts !== existing.maxAttempts) ||
      (d.displayMode !== undefined && d.displayMode !== existing.displayMode) ||
      (d.revealMode !== undefined && d.revealMode !== existing.revealMode) ||
      (d.shuffleQuestions !== undefined && d.shuffleQuestions !== existing.shuffleQuestions) ||
      (d.shuffleChoices !== undefined && d.shuffleChoices !== existing.shuffleChoices) ||
      reqOpenAt !== (existing.openAt?.getTime() ?? null) ||
      reqCloseAt !== (existing.closeAt?.getTime() ?? null);
    if (lockedSettingChanged) {
      return NextResponse.json(
        {
          error:
            "Bài kiểm tra đã có lượt làm bài của sinh viên, đã khóa chỉnh sửa thời gian làm, số lượt tối đa, giờ mở/đóng, chế độ hiện đáp án và cài đặt trộn câu/đáp án để đảm bảo công bằng giữa các sinh viên.",
        },
        { status: 400 }
      );
    }
  }

  const nextClasses =
    d.allowedClassIds ?? existing.allowedClasses.map((c) => c.classId);
  const nextStudents =
    d.allowedStudentIds ?? existing.allowedStudents.map((s) => s.studentId);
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

  if (nextStatus === "PUBLISHED") {
    const [activeTargetedStudents, activeClassStudents] = await Promise.all([
      nextStudents.length > 0
        ? prisma.user.count({
            where: {
              id: { in: nextStudents },
              role: "STUDENT",
              status: "ACTIVE",
            },
          })
        : Promise.resolve(0),
      nextClasses.length > 0
        ? prisma.classEnrollment.count({
            where: {
              classId: { in: nextClasses },
              student: { role: "STUDENT", status: "ACTIVE" },
            },
          })
        : Promise.resolve(0),
    ]);
    if (activeTargetedStudents + activeClassStudents === 0) {
      return NextResponse.json(
        {
          error:
            "Các lớp hoặc danh sách học sinh được chọn hiện chưa có sinh viên nào đang hoạt động (ACTIVE). Không thể xuất bản bài kiểm tra cho lớp rỗng.",
        },
        { status: 400 }
      );
    }
  }

  if (d.questions) {
    for (let i = 0; i < d.questions.length; i++) {
      const q = d.questions[i];
      const semantic = validateParsedQuestion({
        index: i + 1,
        questionType: q.questionType,
        content: q.content,
        choices: q.choices.map((c) => ({
          label: c.label as ChoiceLabel,
          content: c.content,
        })),
        correctOption: (q.correctOption as ChoiceLabel | null) ?? null,
        essaySubtype: q.essaySubtype ?? null,
        essayPromptHint: q.essayPromptHint ?? undefined,
        essaySampleAnswer: q.essaySampleAnswer ?? undefined,
        essayAcceptableAnswers: q.essayAcceptableAnswers || [],
        matchingPairs: q.matchingPairs || [],
        audioFileKey: q.audioFileKey || null,
        audioFileName: q.audioFileName || null,
        explanation: q.explanation || "",
      });
      if (semantic.errors.length > 0) {
        return NextResponse.json(
          { error: semantic.errors[0] },
          { status: 400 }
        );
      }
    }
  }

  let validatedSectionsResult: ReturnType<typeof resolveValidatedSections> | null =
    null;

  if (d.questions || d.sections) {
    const questionsForSectionCheck =
      d.questions ||
      existing.questions.map((q) => ({
        questionType: q.questionType,
        content: q.content,
        explanation: q.explanation || "",
        choices: q.choices.map((c) => ({
          label: c.label as "A" | "B" | "C" | "D",
          content: c.content,
        })),
        correctOption: (q.correctOptionLabel as "A" | "B" | "C" | "D" | null) ?? null,
        essaySubtype: q.essaySubtype,
        essayPromptHint: q.essayPromptHint,
        essaySampleAnswer: q.essaySampleAnswer,
        essayAcceptableAnswers: Array.isArray(q.essayAcceptableAnswers)
          ? (q.essayAcceptableAnswers as string[])
          : [],
        matchingPairs: Array.isArray(q.matchingPairs)
          ? (q.matchingPairs as Array<{ id: string; left: string; right: string }>)
          : [],
        audioFileName: q.audioFileName,
        audioFileKey: q.audioFileKey,
        audioFileSize: q.audioFileSize,
        audioMimeType: q.audioMimeType,
      }));

    validatedSectionsResult = resolveValidatedSections({
      questions: questionsForSectionCheck,
      sectionsInput:
        d.sections ||
        existing.sections.map((s) => ({
          type: s.type,
          title: s.title,
          instructions: s.instructions,
          points: s.points,
        })),
    });

    if (!validatedSectionsResult.ok) {
      return NextResponse.json(
        { error: validatedSectionsResult.error },
        { status: 400 }
      );
    }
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

    const sectionIdByType = new Map<string, string>();
    if (validatedSectionsResult && validatedSectionsResult.ok) {
      await tx.examSection.deleteMany({ where: { examId: id } });
      for (const sec of validatedSectionsResult.sections) {
        const createdSec = await tx.examSection.create({
          data: {
            examId: id,
            type: sec.type,
            title: sec.title,
            instructions: sec.instructions,
            orderIndex: sec.orderIndex,
            points: sec.points,
          },
        });
        sectionIdByType.set(sec.type, createdSec.id);
      }
    } else {
      for (const sec of existing.sections) {
        sectionIdByType.set(sec.type, sec.id);
      }
    }

    if (d.questions) {
      await tx.question.deleteMany({ where: { examId: id } });
      for (let i = 0; i < d.questions.length; i++) {
        const q = d.questions[i];
        const sectionId = sectionIdByType.get(q.questionType)!;
        const createdQuestion = await tx.question.create({
          data: buildQuestionCreateData({
            examId: id,
            orderIndex: i + 1,
            sectionId,
            q,
          }),
        });

        if (
          (q.questionType === "MULTIPLE_CHOICE" ||
            q.questionType === "LISTENING") &&
          q.choices.length > 0
        ) {
          await tx.choice.createMany({
            data: q.choices.map((c, cIdx) => ({
              questionId: createdQuestion.id,
              label: c.label,
              content: c.content.trim(),
              isCorrect: c.label === q.correctOption,
              orderIndex: cIdx,
            })),
          });
        }
      }
    } else if (d.sections && validatedSectionsResult?.ok) {
      // Nếu chỉ chỉnh điểm các phần mà không thay đổi danh sách câu hỏi, gắn lại sectionId mới
      for (const q of existing.questions) {
        const nextSectionId = sectionIdByType.get(q.questionType);
        if (nextSectionId && nextSectionId !== q.sectionId) {
          await tx.question.update({
            where: { id: q.id },
            data: { sectionId: nextSectionId },
          });
        }
      }
    }

    return tx.exam.update({
      where: { id },
      data: {
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.subject !== undefined ? { subject: d.subject } : {}),
        ...(d.language !== undefined ? { language: d.language } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.durationMinutes !== undefined
          ? { durationMinutes: d.durationMinutes }
          : {}),
        ...(d.maxAttempts !== undefined ? { maxAttempts: d.maxAttempts } : {}),
        ...(d.displayMode !== undefined ? { displayMode: d.displayMode } : {}),
        ...(d.revealMode !== undefined ? { revealMode: d.revealMode } : {}),
        ...(d.shuffleQuestions !== undefined
          ? { shuffleQuestions: d.shuffleQuestions }
          : {}),
        ...(d.shuffleChoices !== undefined
          ? { shuffleChoices: d.shuffleChoices }
          : {}),
        ...(d.antiCheatMode !== undefined
          ? { antiCheatMode: d.antiCheatMode }
          : {}),
        ...(d.blockCopyPaste !== undefined
          ? { blockCopyPaste: d.blockCopyPaste }
          : {}),
        ...(d.isMiniTest !== undefined ? { isMiniTest: d.isMiniTest } : {}),
        ...(d.openAt !== undefined
          ? { openAt: d.openAt ? new Date(d.openAt) : null }
          : {}),
        ...(d.closeAt !== undefined
          ? { closeAt: d.closeAt ? new Date(d.closeAt) : null }
          : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
      },
    });
  });

  if (d.questions) {
    const oldKeys = Array.from(
      new Set(
        existing.questions
          .map((q) => q.audioFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    const nextKeySet = new Set(
      d.questions
        .map((q) => q.audioFileKey)
        .filter((k): k is string => Boolean(k))
    );
    for (const key of oldKeys.filter((k) => !nextKeySet.has(k))) {
      const refCount = await prisma.question.count({
        where: { audioFileKey: key },
      });
      if (refCount === 0) {
        try {
          await deleteUploadedStorageFile(key);
        } catch {
          // Best-effort orphan audio cleanup
        }
      }
    }
  }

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

  const examMeta = await prisma.exam.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      sourceFileKey: true,
      questions: { select: { audioFileKey: true } },
      _count: { select: { attempts: true } },
    },
  });

  if (examMeta && examMeta._count.attempts > 0) {
    return NextResponse.json(
      {
        error: `Đề "${examMeta.title}" đã có ${examMeta._count.attempts} lượt làm bài của sinh viên nên không thể xóa để bảo toàn lịch sử & điểm số. Hãy chuyển trạng thái về Đóng hoặc Nháp thay vì xóa.`,
      },
      { status: 400 }
    );
  }

  await prisma.exam.delete({ where: { id } });

  if (examMeta) {
    if (examMeta.sourceFileKey) {
      const refCount = await prisma.exam.count({
        where: { sourceFileKey: examMeta.sourceFileKey },
      });
      if (refCount === 0) {
        await deleteUploadedStorageFile(examMeta.sourceFileKey).catch(() => {});
      }
    }
    const audioKeys = Array.from(
      new Set(
        examMeta.questions
          .map((q) => q.audioFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    for (const aKey of audioKeys) {
      const refCount = await prisma.question.count({
        where: { audioFileKey: aKey },
      });
      if (refCount === 0) {
        await deleteUploadedStorageFile(aKey).catch(() => {});
      }
    }
  }
  return NextResponse.json({ ok: true });
}
