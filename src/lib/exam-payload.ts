import { EssaySubtype, ExamSectionType, Prisma } from "@prisma/client";
import { z } from "zod";
import {
  buildDefaultSectionsForTypes,
  rebalanceSectionsTo10,
  SECTION_LABELS,
  SECTION_ORDER,
  sumSectionPoints,
} from "./exam-sections";
import { QuestionKind } from "./parsers/types";
import { sanitizeQuestionExplanation } from "./parsers/common";

export const choiceInputSchema = z.object({
  label: z.enum(["A", "B", "C", "D"]),
  content: z.string().trim(),
});

export const matchingPairInputSchema = z.object({
  id: z.string().trim().min(1),
  left: z.string().trim().min(1, "Vế trái của cặp nối không được để trống."),
  right: z.string().trim().min(1, "Vế phải của cặp nối không được để trống."),
});

export const ALLOWED_AUDIO_MIME_INPUTS = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
] as const;

export const ALLOWED_IMAGE_MIME_INPUTS = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
] as const;

export const questionInputSchema = z
  .object({
    questionType: z.nativeEnum(ExamSectionType).default("MULTIPLE_CHOICE"),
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
    audioFileName: z.string().nullable().optional(),
    audioFileKey: z.string().nullable().optional(),
    audioFileSize: z.number().int().nullable().optional(),
    audioMimeType: z
      .preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? null : v),
        z.enum(ALLOWED_AUDIO_MIME_INPUTS).nullable().optional()
      ),
    imageFileName: z.string().nullable().optional(),
    imageFileKey: z.string().nullable().optional(),
    imageFileSize: z.number().int().nullable().optional(),
    imageMimeType: z
      .preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? null : v),
        z.enum(ALLOWED_IMAGE_MIME_INPUTS).nullable().optional()
      ),
  })
  .superRefine((q, ctx) => {
    if (q.questionType === "ESSAY") {
      if (!q.essaySubtype) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Câu tự luận cần chọn dạng (English → Vietnamese, Vietnamese → English hoặc Viết lại câu).",
        });
      }
      if (!q.essaySampleAnswer?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Câu tự luận cần có đáp án mẫu.",
        });
      }
      return;
    }

    if (q.questionType === "MATCHING") {
      if (!q.matchingPairs || q.matchingPairs.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Câu Matching cần ít nhất 2 cặp nối.",
        });
      } else {
        const seenRight = new Set<string>();
        for (const pair of q.matchingPairs) {
          const norm = pair.right.trim().toLowerCase();
          if (seenRight.has(norm)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Câu Matching bị trùng nội dung định nghĩa ở cột phải ("${pair.right.trim()}").`,
            });
            break;
          }
          seenRight.add(norm);
        }
      }
      return;
    }

    // MULTIPLE_CHOICE, READING hoặc LISTENING
    const allowEmptyChoiceText =
      q.questionType === "LISTENING" && Boolean(q.imageFileKey?.trim());
    if (!allowEmptyChoiceText) {
      const emptyChoice = q.choices.find((c) => !c.content.trim());
      if (emptyChoice) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nội dung lựa chọn không được để trống.",
        });
      }
    }
    if (q.choices.length < 2 || q.choices.length > 4) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Câu trắc nghiệm / bài đọc / nghe cần từ 2 đến 4 lựa chọn A/B/C/D.",
      });
    }
    const labels = q.choices.map((c) => c.label);
    if (!q.correctOption || !labels.includes(q.correctOption)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Đáp án đúng "${q.correctOption || ""}" không khớp các lựa chọn.`,
      });
    }
    if (new Set(labels).size !== labels.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Có ký tự lựa chọn bị trùng lặp.",
      });
    }
  });

export const sectionInputSchema = z.object({
  type: z.nativeEnum(ExamSectionType),
  title: z.string().trim().min(1).optional(),
  instructions: z.string().optional().nullable(),
  points: z.number().min(0.25).max(10),
});

export type NormalizedQuestionInput = z.infer<typeof questionInputSchema>;
export type NormalizedSectionInput = z.infer<typeof sectionInputSchema>;

export function resolveValidatedSections(params: {
  questions: Array<{ questionType: ExamSectionType }>;
  sectionsInput?: NormalizedSectionInput[];
}):
  | {
      ok: true;
      sections: Array<{
        type: ExamSectionType;
        title: string;
        instructions: string | null;
        orderIndex: number;
        points: number;
      }>;
    }
  | { ok: false; error: string } {
  const presentTypes = SECTION_ORDER.filter((t) =>
    params.questions.some((q) => q.questionType === t)
  ) as ExamSectionType[];

  if (presentTypes.length === 0) {
    return { ok: false, error: "Bài kiểm tra cần ít nhất 1 câu hỏi." };
  }

  if (!params.sectionsInput || params.sectionsInput.length === 0) {
    const defaults = rebalanceSectionsTo10(
      buildDefaultSectionsForTypes(presentTypes as QuestionKind[])
    );
    return {
      ok: true,
      sections: defaults.map((s) => ({
        type: s.type as ExamSectionType,
        title: s.title,
        instructions: null,
        orderIndex: s.orderIndex,
        points: s.points,
      })),
    };
  }

  const byType = new Map(params.sectionsInput.map((s) => [s.type, s]));
  const missingTypes = presentTypes.filter((t) => !byType.has(t));
  if (missingTypes.length > 0) {
    return {
      ok: false,
      error: `Thiếu cấu hình điểm cho phần: ${missingTypes
        .map((t) => SECTION_LABELS[t])
        .join(", ")}.`,
    };
  }

  const ordered = presentTypes.map((type, idx) => {
    const inp = byType.get(type)!;
    return {
      type,
      title: inp.title?.trim() || SECTION_LABELS[type],
      instructions: inp.instructions?.trim() || null,
      orderIndex: idx + 1,
      points: Math.round(inp.points * 100) / 100,
    };
  });

  const sum = sumSectionPoints(ordered);
  if (Math.abs(sum - 10) > 0.001) {
    return {
      ok: false,
      error: `Tổng điểm các phần phải bằng đúng 10 điểm (hiện tại: ${sum} điểm).`,
    };
  }

  return { ok: true, sections: ordered };
}

export function buildQuestionCreateData(params: {
  examId: string;
  orderIndex: number;
  sectionId: string;
  q: NormalizedQuestionInput;
}): Prisma.QuestionUncheckedCreateInput {
  const { q } = params;
  return {
    examId: params.examId,
    sectionId: params.sectionId,
    orderIndex: params.orderIndex,
    questionType: q.questionType,
    readingPassage:
      q.questionType === "READING" ? q.readingPassage?.trim() || null : null,
    content: q.content.trim(),
    explanation: sanitizeQuestionExplanation(q.explanation) || null,
    correctOptionLabel:
      q.questionType === "MULTIPLE_CHOICE" ||
      q.questionType === "READING" ||
      q.questionType === "LISTENING"
        ? q.correctOption ?? null
        : null,
    essaySubtype: q.questionType === "ESSAY" ? q.essaySubtype ?? null : null,
    essayPromptHint:
      q.questionType === "ESSAY" ? q.essayPromptHint?.trim() || null : null,
    essaySampleAnswer:
      q.questionType === "ESSAY" ? q.essaySampleAnswer?.trim() || null : null,
    essayAcceptableAnswers:
      q.questionType === "ESSAY" && q.essayAcceptableAnswers.length > 0
        ? q.essayAcceptableAnswers.map((a) => a.trim()).filter(Boolean)
        : Prisma.JsonNull,
    matchingPairs:
      q.questionType === "MATCHING" && q.matchingPairs.length > 0
        ? q.matchingPairs
        : Prisma.JsonNull,
    audioFileName: q.questionType === "LISTENING" ? q.audioFileName || null : null,
    audioFileKey: q.questionType === "LISTENING" ? q.audioFileKey || null : null,
    audioFileSize: q.questionType === "LISTENING" ? q.audioFileSize ?? null : null,
    audioMimeType: q.questionType === "LISTENING" ? q.audioMimeType || null : null,
    imageFileName: q.questionType === "LISTENING" ? q.imageFileName || null : null,
    imageFileKey: q.questionType === "LISTENING" ? q.imageFileKey || null : null,
    imageFileSize: q.questionType === "LISTENING" ? q.imageFileSize ?? null : null,
    imageMimeType: q.questionType === "LISTENING" ? q.imageMimeType || null : null,
  };
}
