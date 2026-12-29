import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApi } from "@/lib/auth/api-guard";
import {
  ALLOWED_AUDIO_MIME_INPUTS,
  ALLOWED_IMAGE_MIME_INPUTS,
} from "@/lib/exam-payload";
import { normalizeClassifiedQuestions } from "@/lib/parsers/classified-normalizer";
import { MAX_QUESTIONS_PER_FILE } from "@/lib/parsers/types";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";
import {
  isOwnedDraftSourceKey,
  readUploadedSourceFile,
} from "@/lib/storage";

const normalizeItemSchema = z.object({
  index: z.number().int().min(1),
  sourceLabel: z.string().optional(),
  importCategory: z.enum([
    "MULTIPLE_CHOICE",
    "READING",
    "ESSAY",
    "LISTENING",
    "WRITING",
    "MATCHING",
  ]),
  questionType: z
    .enum(["MULTIPLE_CHOICE", "READING", "ESSAY", "LISTENING", "MATCHING"])
    .optional(),
  readingPassage: z.string().optional().nullable(),
  content: z.string().optional().default(""),
  choices: z
    .array(
      z.object({
        label: z.enum(["A", "B", "C", "D"]),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
  correctOption: z.enum(["A", "B", "C", "D"]).nullable().optional(),
  essaySubtype: z
    .enum(["EN_TO_VI", "VI_TO_EN", "SENTENCE_REWRITE"])
    .nullable()
    .optional(),
  essayPromptHint: z.string().optional(),
  essaySampleAnswer: z.string().optional(),
  essayAcceptableAnswers: z.array(z.string()).optional(),
  matchingPairs: z
    .array(
      z.object({
        id: z.string(),
        left: z.string(),
        right: z.string(),
      })
    )
    .optional(),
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
  explanation: z.string().optional().default(""),
  rawSnippet: z.string().optional(),
  aiChanges: z.array(z.string()).optional(),
  aiUncertain: z.boolean().optional(),
  aiUncertaintyReason: z.string().optional(),
});

const requestSchema = z.object({
  fileType: z.enum(["docx", "pdf", "pptx", "xlsx", "csv"]).optional(),
  sourceFileKey: z.string().optional().nullable(),
  questions: z
    .array(normalizeItemSchema)
    .min(1, "Cần ít nhất 1 câu hỏi để chuẩn hóa và kiểm tra dữ liệu.")
    .max(
      MAX_QUESTIONS_PER_FILE,
      `Tối đa ${MAX_QUESTIONS_PER_FILE} câu hỏi mỗi lần chuẩn hóa.`
    ),
});

export async function POST(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const [burst, hourlyQuota] = await Promise.all([
    consumeDistributedRateLimit({
      key: `ai_normalize_user:${guard.user.id}`,
      maxRequests: 12,
      windowMs: 60_000,
    }),
    consumeDistributedRateLimit({
      key: `gemini_quota_hourly:${guard.user.id}`,
      maxRequests: 80,
      windowMs: 3_600_000,
    }),
  ]);
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn yêu cầu AI chuẩn hóa quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
      burst.retryAfterSeconds
    );
  }
  if (!hourlyQuota.allowed) {
    return burstRateLimitResponse(
      "Bạn đã dùng hết hạn mức chuẩn hóa AI trong giờ này. Vui lòng thử lại sau.",
      hourlyQuota.retryAfterSeconds
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu phân loại câu hỏi gửi lên không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const { fileType, sourceFileKey, questions } = parsed.data;
    let sourceBuffer: Buffer | undefined;

    if (sourceFileKey && fileType) {
      if (
        !isOwnedDraftSourceKey(
          sourceFileKey,
          guard.user.id,
          guard.user.role
        )
      ) {
        return NextResponse.json(
          { error: "Không có quyền truy cập file nguồn tạm của giảng viên khác." },
          { status: 403 }
        );
      }
      try {
        sourceBuffer = await readUploadedSourceFile(sourceFileKey);
      } catch {
        // Nếu file draft tạm không còn trên đĩa/storage, vẫn chuẩn hóa theo rawSnippet & dữ liệu hiện tại
        sourceBuffer = undefined;
      }
    }

    const result = await normalizeClassifiedQuestions({
      items: questions.map((q) => ({
        ...q,
        readingPassage: q.readingPassage || undefined,
      })),
      fileType,
      sourceBuffer,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Teacher classified normalize error:", err);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi khi AI chuẩn hóa và kiểm tra dữ liệu." },
      { status: 500 }
    );
  }
}
