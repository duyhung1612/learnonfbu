import { AttemptStatus, EssayGradingStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  computeAttemptBreakdown,
  computeMatchingRatio,
  isEssayAutoMatch,
} from "@/lib/grading";

export const PAPER_HANDWRITING_DISCLAIMER =
  "Lưu ý quan trọng: Chữ viết tay trên bài thi giấy khó đọc chính xác 100% — hệ thống AI chỉ trích xuất và gợi ý điểm sơ bộ, giảng viên luôn kiểm tra lại trước khi chốt điểm chính thức.";

export interface PaperUploadValidationResult {
  ok: boolean;
  mimeType?: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  error?: string;
}

export function validatePaperUploadMagicBytes(
  buf: Buffer,
  fileName: string
): PaperUploadValidationResult {
  if (!buf || buf.length < 8) {
    return { ok: false, error: "File bài thi giấy bị rỗng hoặc quá nhỏ." };
  }
  if (buf.length > 10 * 1024 * 1024) {
    return {
      ok: false,
      error: "Dung lượng ảnh/PDF bài thi giấy tối đa 10 MB.",
    };
  }

  const lower = fileName.toLowerCase();
  const isPdf = buf.subarray(0, 5).toString("ascii") === "%PDF-";
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP";

  if (isPdf && (lower.endsWith(".pdf") || !lower.includes("."))) {
    return { ok: true, mimeType: "application/pdf" };
  }
  if (isPng) return { ok: true, mimeType: "image/png" };
  if (isJpeg) return { ok: true, mimeType: "image/jpeg" };
  if (isWebp) return { ok: true, mimeType: "image/webp" };

  return {
    ok: false,
    error:
      "File không đúng định dạng ảnh (.jpg, .png, .webp) hoặc .pdf hợp lệ (đã kiểm tra magic bytes).",
  };
}

export interface ExtractedPaperAnswerItem {
  questionIndex: number;
  selectedOptionLabel?: string | null;
  essayText?: string | null;
  suggestedEssayScoreRatio?: number | null;
  matchingPairs?: Record<string, string> | null;
  confidenceNote?: string | null;
}

export async function extractPaperAnswersWithVision(params: {
  fileBuffer: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  questions: Array<{
    orderIndex: number;
    questionType: string;
    content: string;
    choices: Array<{ label: string; content: string }>;
    essaySampleAnswer: string | null;
    matchingPairs: unknown;
  }>;
}): Promise<{
  ok: boolean;
  items: ExtractedPaperAnswerItem[];
  rawSummary: string;
  error?: string;
}> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return {
      ok: false,
      items: [],
      rawSummary: "",
      error:
        "Chưa cấu hình GEMINI_API_KEY trên máy chủ để AI đọc ảnh/scan bài thi giấy tự động. Bạn vẫn có thể nhập nhanh đáp án giấy trực tiếp bên dưới.",
    };
  }

  const promptQuestionList = params.questions
    .map((q) => {
      if (q.questionType === "ESSAY") {
        return `Câu ${q.orderIndex} [ESSAY]: ${q.content.slice(0, 180)} | Đáp án mẫu: ${(
          q.essaySampleAnswer || ""
        ).slice(0, 140)}`;
      }
      if (q.questionType === "MATCHING") {
        return `Câu ${q.orderIndex} [MATCHING]: ${q.content.slice(0, 140)} | Cặp gợi ý: ${JSON.stringify(
          q.matchingPairs || []
        ).slice(0, 220)}`;
      }
      const choiceLabels = q.choices.map((c) => `${c.label}: ${c.content.slice(0, 60)}`).join(" ; ");
      return `Câu ${q.orderIndex} [${q.questionType}]: ${q.content.slice(
        0,
        140
      )} (${choiceLabels})`;
    })
    .join("\n");

  const prompt = `Bạn là trợ lý chấm bài thi giấy tiếng Anh cho Learn on FBU.
Hãy đọc ảnh/file scan bài làm giấy được đính kèm và đối chiếu với danh sách câu hỏi bên dưới.
Trả về JSON thuần (KHÔNG bọc markdown code fence) theo đúng schema:
{
  "summary": "tóm tắt ngắn tình trạng bài giấy, độ rõ chữ viết tay",
  "answers": [
    {
      "questionIndex": 1,
      "selectedOptionLabel": "A" hoặc null,
      "essayText": "nội dung viết tay đọc được nếu là câu ESSAY" hoặc null,
      "suggestedEssayScoreRatio": số từ 0 đến 1 (ví dụ 0.75) nếu là ESSAY hoặc null,
      "matchingPairs": { "<id>": "<right text>" } hoặc null,
      "confidenceNote": "ghi chú ngắn (ví dụ: khoanh rõ B, hoặc chữ viết tay hơi mờ)"
    }
  ]
}
Quy tắc:
- Với Trắc nghiệm / Nghe / Đọc: chỉ điền selectedOptionLabel (chữ in hoa A/B/C/D/...). Nếu bỏ trống hoặc không đọc được, để null và ghi rõ trong confidenceNote.
- Với Tự luận (ESSAY): chép lại câu trả lời viết tay vào essayText và chấm gợi ý tỷ lệ đúng 0..1 trong suggestedEssayScoreRatio dựa trên mức độ khớp ý với Đáp án mẫu. Không chấm quá khắt khe nhưng ghi rõ nếu chữ khó đọc.
- Trả đủ các câu có trong danh sách câu hỏi.

Danh sách câu hỏi của đề:
${promptQuestionList}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);

  try {
    const model =
      (process.env.GEMINI_PAPER_MODEL || "gemini-2.5-flash").trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: params.mimeType,
                    data: params.fileBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        ok: false,
        items: [],
        rawSummary: "",
        error: `Gemini Vision API lỗi (HTTP ${res.status}): ${errText.slice(0, 180)}`,
      };
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText =
      json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("\n")
        .trim() || "";

    if (!rawText) {
      return {
        ok: false,
        items: [],
        rawSummary: "",
        error: "AI không trả về dữ liệu trích xuất từ ảnh bài thi.",
      };
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned) as {
      summary?: string;
      answers?: ExtractedPaperAnswerItem[];
    };

    return {
      ok: true,
      items: Array.isArray(parsed.answers) ? parsed.answers : [],
      rawSummary:
        typeof parsed.summary === "string"
          ? parsed.summary
          : "Đã đọc xong bài thi giấy.",
    };
  } catch (err) {
    return {
      ok: false,
      items: [],
      rawSummary: "",
      error:
        err instanceof Error
          ? err.message
          : "Không thể phân tích file bài thi giấy.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function gradeAndSavePaperAttempt(params: {
  examId: string;
  studentId: string;
  paperSheetFileName: string;
  extractedItems: ExtractedPaperAnswerItem[];
  rawSummary: string;
}) {
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const exam = await tx.exam.findUnique({
        where: { id: params.examId },
        include: {
          sections: { orderBy: { orderIndex: "asc" } },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: { choices: { orderBy: { orderIndex: "asc" } } },
          },
        },
      });
      if (!exam || exam.deletedAt) {
        throw new Error("Không tìm thấy bài kiểm tra hợp lệ.");
      }

      const maxAttemptRow = await tx.attempt.aggregate({
        where: { examId: exam.id, studentId: params.studentId },
        _max: { attemptNumber: true },
      });
      const nextAttemptNumber = (maxAttemptRow._max.attemptNumber ?? 0) + 1;

      const byIndex = new Map<number, ExtractedPaperAnswerItem>();
      for (const item of params.extractedItems) {
        if (Number.isInteger(item.questionIndex)) {
          byIndex.set(item.questionIndex, item);
        }
      }

      const attempt = await tx.attempt.create({
        data: {
          studentId: params.studentId,
          examId: exam.id,
          attemptNumber: nextAttemptNumber,
          questionOrder: exam.questions.map((q) => q.id),
          startedAt: now,
          expiresAt: now,
          submittedAt: now,
          durationSeconds: 1,
          totalQuestions: exam.questions.length,
          status: AttemptStatus.SUBMITTED,
          source: "PAPER",
          paperSheetFileName: params.paperSheetFileName,
        },
      });

      const evaluatedAnswers: Array<{
        questionId: string;
        isCorrect: boolean | null;
        autoScoreRatio: number | null;
        manualScoreRatio: number | null;
        essayStatus: EssayGradingStatus | null;
        matchingAnswers: unknown;
      }> = [];

      const previewItems: Array<{
        orderIndex: number;
        questionType: string;
        content: string;
        pickedLabel: string | null;
        correctLabel: string | null;
        textAnswer: string | null;
        suggestedRatio: number | null;
        isCorrect: boolean | null;
        confidenceNote: string | null;
      }> = [];

      for (const q of exam.questions) {
        const extracted = byIndex.get(q.orderIndex);

        if (q.questionType === "ESSAY") {
          const textAnswer = (extracted?.essayText || "").trim();
          const autoMatched = isEssayAutoMatch(
            textAnswer,
            q.essaySampleAnswer,
            q.essayAcceptableAnswers
          );
          const aiRatioRaw = extracted?.suggestedEssayScoreRatio;
          const suggestedRatio =
            typeof aiRatioRaw === "number" && Number.isFinite(aiRatioRaw)
              ? Math.max(0, Math.min(1, Math.round(aiRatioRaw * 100) / 100))
              : autoMatched
              ? 1
              : 0;
          const isCorrect = autoMatched;

          await tx.attemptAnswer.create({
            data: {
              attemptId: attempt.id,
              questionId: q.id,
              textAnswer: textAnswer || null,
              isCorrect,
              autoScoreRatio: suggestedRatio,
              essayStatus: EssayGradingStatus.NEEDS_TEACHER_REVIEW,
              teacherFeedback: extracted?.confidenceNote
                ? `[AI đọc bài giấy] ${extracted.confidenceNote}`
                : "[AI đọc bài giấy — Chờ giáo viên kiểm tra lại chữ viết tay và chốt điểm]",
            },
          });

          evaluatedAnswers.push({
            questionId: q.id,
            isCorrect,
            autoScoreRatio: suggestedRatio,
            manualScoreRatio: null,
            essayStatus: EssayGradingStatus.NEEDS_TEACHER_REVIEW,
            matchingAnswers: null,
          });

          previewItems.push({
            orderIndex: q.orderIndex,
            questionType: q.questionType,
            content: q.content,
            pickedLabel: null,
            correctLabel: q.essaySampleAnswer || null,
            textAnswer: textAnswer || null,
            suggestedRatio,
            isCorrect: null,
            confidenceNote: extracted?.confidenceNote || null,
          });
        } else if (q.questionType === "MATCHING") {
          const matchRes = computeMatchingRatio(
            extracted?.matchingPairs ?? null,
            q.matchingPairs
          );
          const isCorrect =
            matchRes.totalPairs > 0 &&
            matchRes.matchedPairs === matchRes.totalPairs;

          await tx.attemptAnswer.create({
            data: {
              attemptId: attempt.id,
              questionId: q.id,
              matchingAnswers:
                (extracted?.matchingPairs as Prisma.InputJsonValue) ??
                Prisma.JsonNull,
              isCorrect,
              autoScoreRatio: matchRes.ratio,
            },
          });

          evaluatedAnswers.push({
            questionId: q.id,
            isCorrect,
            autoScoreRatio: matchRes.ratio,
            manualScoreRatio: null,
            essayStatus: null,
            matchingAnswers: extracted?.matchingPairs ?? null,
          });

          previewItems.push({
            orderIndex: q.orderIndex,
            questionType: q.questionType,
            content: q.content,
            pickedLabel: null,
            correctLabel: null,
            textAnswer: null,
            suggestedRatio: matchRes.ratio,
            isCorrect,
            confidenceNote: extracted?.confidenceNote || null,
          });
        } else {
          const rawLabel = (extracted?.selectedOptionLabel || "")
            .trim()
            .toUpperCase();
          const pickedChoice =
            rawLabel
              ? q.choices.find(
                  (c) => c.label.trim().toUpperCase() === rawLabel
                ) ?? null
              : null;
          const correctChoice = q.choices.find((c) => c.isCorrect) ?? null;
          const isCorrect = Boolean(pickedChoice && pickedChoice.isCorrect);

          await tx.attemptAnswer.create({
            data: {
              attemptId: attempt.id,
              questionId: q.id,
              selectedChoiceId: pickedChoice?.id ?? null,
              isCorrect,
              autoScoreRatio: isCorrect ? 1 : 0,
            },
          });

          evaluatedAnswers.push({
            questionId: q.id,
            isCorrect,
            autoScoreRatio: isCorrect ? 1 : 0,
            manualScoreRatio: null,
            essayStatus: null,
            matchingAnswers: null,
          });

          previewItems.push({
            orderIndex: q.orderIndex,
            questionType: q.questionType,
            content: q.content,
            pickedLabel: pickedChoice?.label ?? (rawLabel || null),
            correctLabel:
              correctChoice?.label ?? q.correctOptionLabel ?? null,
            textAnswer: null,
            suggestedRatio: isCorrect ? 1 : 0,
            isCorrect,
            confidenceNote: extracted?.confidenceNote || null,
          });
        }
      }

      const breakdown = computeAttemptBreakdown({
        sections: exam.sections,
        questions: exam.questions,
        answers: evaluatedAnswers,
      });

      const isAwaitingEssayReview =
        breakdown.essayGradingStatus !== null &&
        breakdown.essayGradingStatus !== "TEACHER_FINALIZED";

      const paperSummary = {
        disclaimer: PAPER_HANDWRITING_DISCLAIMER,
        aiSummary: params.rawSummary,
        estimatedTotalScore: breakdown.totalScore,
        objectiveCorrectCount: breakdown.correctCount,
        totalQuestions: breakdown.totalQuestions,
        hasEssayAwaitingReview: isAwaitingEssayReview,
      };

      const savedAttempt = await tx.attempt.update({
        where: { id: attempt.id },
        data: {
          correctCount: isAwaitingEssayReview ? null : breakdown.correctCount,
          score: isAwaitingEssayReview ? null : breakdown.totalScore,
          sectionScores: isAwaitingEssayReview
            ? Prisma.JsonNull
            : (breakdown.sectionBreakdown as unknown as Prisma.InputJsonValue),
          essayGradingStatus: breakdown.essayGradingStatus,
          paperAiSummary: paperSummary as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        attemptId: savedAttempt.id,
        examId: exam.id,
        examTitle: exam.title,
        score: isAwaitingEssayReview ? null : breakdown.totalScore,
        estimatedTotalScore: breakdown.totalScore,
        correctCount: breakdown.correctCount,
        totalQuestions: breakdown.totalQuestions,
        sectionBreakdown: breakdown.sectionBreakdown,
        hasEssayAwaitingReview: isAwaitingEssayReview,
        essayGradingStatus: breakdown.essayGradingStatus,
        summary: paperSummary,
        previewItems,
      };
    },
    { maxWait: 10000, timeout: 20000 }
  );
}
