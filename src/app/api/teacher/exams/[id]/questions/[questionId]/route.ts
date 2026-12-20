import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { EssaySubtype, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  choiceInputSchema,
  matchingPairInputSchema,
} from "@/lib/exam-payload";
import { sanitizeQuestionExplanation } from "@/lib/parsers/common";
import {
  CHOICE_LABELS,
  ChoiceLabel,
  validateParsedQuestion,
} from "@/lib/parsers/types";

const patchSingleQuestionSchema = z.object({
  readingPassage: z.string().optional().nullable(),
  content: z.string().trim().min(1, "Nội dung câu hỏi không được để trống."),
  explanation: z.string().optional().default(""),
  choices: z.array(choiceInputSchema).optional().default([]),
  correctOption: z.enum(["A", "B", "C", "D"]).nullable().optional(),
  essaySubtype: z.nativeEnum(EssaySubtype).nullable().optional(),
  essayPromptHint: z.string().optional().nullable(),
  essaySampleAnswer: z.string().optional().nullable(),
  essayAcceptableAnswers: z.array(z.string()).optional().default([]),
  matchingPairs: z.array(matchingPairInputSchema).optional().default([]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; questionId: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: examId, questionId } = await context.params;
  const access = await canTeacherManageExam({
    userId: guard.user.id,
    role: guard.user.role,
    examId,
  });
  if (!access.allowed || !access.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền chỉnh sửa câu hỏi trong bài kiểm tra này." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSingleQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Dữ liệu câu hỏi không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const [exam, question] = await Promise.all([
    prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, title: true, status: true, deletedAt: true },
    }),
    prisma.question.findFirst({
      where: { id: questionId, examId },
      include: { choices: { orderBy: { orderIndex: "asc" } } },
    }),
  ]);

  if (!exam) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }
  if (exam.deletedAt) {
    return NextResponse.json(
      {
        error:
          "Bài kiểm tra đang ở trong thùng rác. Vui lòng khôi phục trước khi chỉnh sửa.",
      },
      { status: 400 }
    );
  }
  if (!question) {
    return NextResponse.json(
      { error: "Không tìm thấy câu hỏi cần sửa trong bài kiểm tra này." },
      { status: 404 }
    );
  }

  const d = parsed.data;
  const isChoiceQuestion =
    question.questionType === "MULTIPLE_CHOICE" ||
    question.questionType === "READING" ||
    question.questionType === "LISTENING";

  const allowEmptyChoiceText =
    question.questionType === "LISTENING" &&
    Boolean(question.imageFileKey?.trim());

  const submittedChoices = isChoiceQuestion
    ? d.choices
        .map((c) => ({
          label: c.label as ChoiceLabel,
          content: c.content.trim(),
        }))
        .filter((c) => (allowEmptyChoiceText ? true : c.content.length > 0))
    : [];

  const semantic = validateParsedQuestion(
    {
      index: question.orderIndex,
      questionType: question.questionType,
      readingPassage:
        question.questionType === "READING"
          ? d.readingPassage ?? undefined
          : undefined,
      content: d.content,
      choices: submittedChoices,
      correctOption: isChoiceQuestion
        ? (d.correctOption as ChoiceLabel | null) ?? null
        : null,
      essaySubtype:
        question.questionType === "ESSAY" ? d.essaySubtype ?? null : null,
      essayPromptHint:
        question.questionType === "ESSAY"
          ? d.essayPromptHint ?? undefined
          : undefined,
      essaySampleAnswer:
        question.questionType === "ESSAY"
          ? d.essaySampleAnswer ?? undefined
          : undefined,
      essayAcceptableAnswers:
        question.questionType === "ESSAY" ? d.essayAcceptableAnswers : [],
      matchingPairs:
        question.questionType === "MATCHING" ? d.matchingPairs : [],
      audioFileKey: question.audioFileKey,
      audioFileName: question.audioFileName,
      imageFileKey: question.imageFileKey,
      imageFileName: question.imageFileName,
      explanation: d.explanation || "",
    },
    { requireListeningAudio: exam.status === "PUBLISHED" }
  );

  if (semantic.errors.length > 0) {
    return NextResponse.json({ error: semantic.errors[0] }, { status: 400 });
  }

  const cleanExplanation = sanitizeQuestionExplanation(d.explanation) || null;
  const cleanAcceptable = d.essayAcceptableAnswers
    .map((a) => a.trim())
    .filter(Boolean);

  const updatedExam = await prisma.$transaction(async (tx) => {
    await tx.question.update({
      where: { id: question.id },
      data: {
        readingPassage:
          question.questionType === "READING"
            ? d.readingPassage?.trim() || null
            : question.readingPassage,
        content: d.content.trim(),
        explanation: cleanExplanation,
        correctOptionLabel: isChoiceQuestion ? d.correctOption ?? null : null,
        essaySubtype:
          question.questionType === "ESSAY" ? d.essaySubtype ?? null : null,
        essayPromptHint:
          question.questionType === "ESSAY"
            ? d.essayPromptHint?.trim() || null
            : null,
        essaySampleAnswer:
          question.questionType === "ESSAY"
            ? d.essaySampleAnswer?.trim() || null
            : null,
        essayAcceptableAnswers:
          question.questionType === "ESSAY" && cleanAcceptable.length > 0
            ? cleanAcceptable
            : Prisma.JsonNull,
        matchingPairs:
          question.questionType === "MATCHING" && d.matchingPairs.length > 0
            ? d.matchingPairs
            : Prisma.JsonNull,
      },
    });

    if (isChoiceQuestion) {
      const existingByLabel = new Map(
        question.choices.map((c) => [c.label, c])
      );
      const submittedByLabel = new Map(
        submittedChoices.map((c) => [c.label, c])
      );

      for (const label of CHOICE_LABELS) {
        const existingChoice = existingByLabel.get(label);
        const nextChoice = submittedByLabel.get(label);
        const isCorrect = label === d.correctOption;

        if (existingChoice && nextChoice) {
          await tx.choice.update({
            where: { id: existingChoice.id },
            data: {
              content: nextChoice.content,
              isCorrect,
            },
          });
        } else if (!existingChoice && nextChoice) {
          await tx.choice.create({
            data: {
              questionId: question.id,
              label,
              content: nextChoice.content,
              isCorrect,
              orderIndex: CHOICE_LABELS.indexOf(label),
            },
          });
        } else if (existingChoice && !nextChoice) {
          // Không xóa Choice cũ để bảo toàn lịch sử câu trả lời của sinh viên
          await tx.choice.update({
            where: { id: existingChoice.id },
            data: { isCorrect: false },
          });
        }
      }
    }

    return tx.exam.update({
      where: { id: examId },
      data: { updatedAt: new Date() },
      select: { updatedAt: true },
    });
  });

  revalidateCacheTagsNow(CACHE_TAGS.homePublic, CACHE_TAGS.examMeta);
  const { ipAddress, xffChain } = extractClientIpInfo(request);
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "EXAM_UPDATE",
    examId,
    detail: `Sửa nhanh Câu ${question.orderIndex} trong "${exam.title}"`,
    ipAddress,
    xffChain,
  });

  return NextResponse.json({
    ok: true,
    examUpdatedAt: updatedExam.updatedAt.toISOString(),
    message: `Đã lưu sửa Câu ${question.orderIndex} (lịch sử làm bài cũ vẫn được giữ nguyên).`,
  });
}
