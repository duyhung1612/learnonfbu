import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  canStudentAccessExam,
  canTeacherManageExam,
} from "@/lib/exam-access";
import { getStudentExtraAttemptsForExam } from "@/lib/batch-access";
import {
  extractPaperAnswersWithVision,
  ExtractedPaperAnswerItem,
  gradeAndSavePaperAttempt,
  PAPER_HANDWRITING_DISCLAIMER,
  validatePaperUploadMagicBytes,
} from "@/lib/paper-grader";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

const manualItemSchema = z.object({
  questionIndex: z.coerce.number().int().min(1),
  selectedOptionLabel: z.string().trim().max(4).nullable().optional(),
  essayText: z.string().max(4000).nullable().optional(),
  suggestedEssayScoreRatio: z.coerce
    .number()
    .min(0)
    .max(1)
    .nullable()
    .optional(),
  matchingPairs: z.record(z.string(), z.string()).nullable().optional(),
  confidenceNote: z.string().max(400).nullable().optional(),
});

export async function POST(request: Request) {
  const guard = await guardApi(["STUDENT", "TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `paper_grade:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn gửi yêu cầu chấm bài thi giấy quá nhanh, vui lòng đợi ít giây.",
      burst.retryAfterSeconds
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { error: "Dữ liệu multipart tải lên bài thi giấy không hợp lệ." },
      { status: 400 }
    );
  }

  const examId = String(formData.get("examId") || "").trim();
  const requestedStudentId = String(formData.get("studentId") || "").trim();
  const manualAnswersRaw = String(formData.get("manualAnswers") || "").trim();
  const fileEntry = formData.get("file");

  if (!examId) {
    return NextResponse.json(
      { error: "Vui lòng chọn bài kiểm tra tương ứng với bài làm giấy." },
      { status: 400 }
    );
  }

  let targetStudentId = guard.user.id;
  if (guard.user.role === "STUDENT") {
    const access = await canStudentAccessExam({
      studentId: guard.user.id,
      examId,
    });
    if (!access.allowed || !access.exam) {
      return NextResponse.json(
        { error: access.reason || "Bạn chưa có quyền làm bài kiểm tra này." },
        { status: 403 }
      );
    }
    const [usedAttempts, extraAttempts] = await Promise.all([
      prisma.attempt.count({
        where: { studentId: guard.user.id, examId },
      }),
      getStudentExtraAttemptsForExam(guard.user.id, examId),
    ]);
    const effectiveMax = access.exam.maxAttempts + extraAttempts;
    if (usedAttempts >= effectiveMax) {
      return NextResponse.json(
        {
          error: `Bạn đã dùng hết ${usedAttempts}/${effectiveMax} lượt của bài này. Hãy mua thêm 3 lượt để tiếp tục.`,
        },
        { status: 400 }
      );
    }
  } else {
    const teacherAccess = await canTeacherManageExam({
      userId: guard.user.id,
      role: guard.user.role,
      examId,
    });
    if (!teacherAccess.allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền chấm bài thi giấy cho đề kiểm tra này." },
        { status: 403 }
      );
    }
    if (!requestedStudentId) {
      return NextResponse.json(
        { error: "Giáo viên / Admin vui lòng chọn sinh viên sở hữu bài giấy." },
        { status: 400 }
      );
    }
    const targetStu = await prisma.user.findFirst({
      where: { id: requestedStudentId, role: "STUDENT" },
      select: { id: true },
    });
    if (!targetStu) {
      return NextResponse.json(
        { error: "Không tìm thấy sinh viên đã chọn." },
        { status: 404 }
      );
    }
    targetStudentId = targetStu.id;
  }

  const examData = await prisma.exam.findUnique({
    where: { id: examId, deletedAt: null },
    include: {
      questions: {
        orderBy: { orderIndex: "asc" },
        include: { choices: { orderBy: { orderIndex: "asc" } } },
      },
    },
  });
  if (!examData || examData.questions.length === 0) {
    return NextResponse.json(
      { error: "Không tìm thấy đề thi hoặc đề thi chưa có câu hỏi." },
      { status: 404 }
    );
  }

  let extractedItems: ExtractedPaperAnswerItem[] = [];
  let rawSummary = "";
  let fileName = "bai-thi-giay.png";

  if (fileEntry && fileEntry instanceof File && fileEntry.size > 0) {
    fileName = fileEntry.name || fileName;
    const fileBuf = Buffer.from(await fileEntry.arrayBuffer());
    const validFile = validatePaperUploadMagicBytes(fileBuf, fileName);
    if (!validFile.ok || !validFile.mimeType) {
      return NextResponse.json(
        { error: validFile.error || "File ảnh/scan bài thi giấy không hợp lệ." },
        { status: 400 }
      );
    }

    if (!manualAnswersRaw) {
      const vision = await extractPaperAnswersWithVision({
        fileBuffer: fileBuf,
        mimeType: validFile.mimeType,
        questions: examData.questions.map((q) => ({
          orderIndex: q.orderIndex,
          questionType: q.questionType,
          content: q.content,
          choices: q.choices.map((c) => ({ label: c.label, content: c.content })),
          essaySampleAnswer: q.essaySampleAnswer,
          matchingPairs: q.matchingPairs,
        })),
      });
      if (!vision.ok) {
        return NextResponse.json(
          {
            error:
              vision.error ||
              "Không thể trích xuất đáp án từ ảnh bài thi giấy.",
            disclaimer: PAPER_HANDWRITING_DISCLAIMER,
          },
          { status: 422 }
        );
      }
      extractedItems = vision.items;
      rawSummary = vision.rawSummary;
    }
  }

  if (manualAnswersRaw) {
    let rawArr: unknown = null;
    try {
      rawArr = JSON.parse(manualAnswersRaw);
    } catch {
      return NextResponse.json(
        { error: "Định dạng manualAnswers JSON không hợp lệ." },
        { status: 400 }
      );
    }
    const parsedArr = z.array(manualItemSchema).safeParse(rawArr);
    if (!parsedArr.success) {
      return NextResponse.json(
        { error: "Dữ liệu đáp án bài thi giấy không hợp lệ." },
        { status: 400 }
      );
    }
    extractedItems = parsedArr.data;
    rawSummary =
      rawSummary || "Đã đối chiếu đáp án bài làm giấy từ ảnh/phiếu trả lời.";
  }

  if (extractedItems.length === 0) {
    return NextResponse.json(
      {
        error:
          "Vui lòng tải ảnh chụp (.jpg/.png/.webp) hoặc file scan .pdf bài làm giấy lên để hệ thống chấm.",
      },
      { status: 400 }
    );
  }

  const graded = await gradeAndSavePaperAttempt({
    examId: examData.id,
    studentId: targetStudentId,
    paperSheetFileName: fileName,
    extractedItems,
    rawSummary,
  });

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "GRADE_PAPER_EXAM",
    examId: examData.id,
    detail: `Chấm bài thi giấy "${examData.title}" (${fileName}) -> Tạm tính ${graded.estimatedTotalScore}/10 (${graded.correctCount}/${graded.totalQuestions} câu tự động${
      graded.hasEssayAwaitingReview ? ", có Tự luận chờ GV chốt" : ""
    })`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json(
    {
      ok: true,
      disclaimer: PAPER_HANDWRITING_DISCLAIMER,
      ...graded,
      redirectToResult: `/student/attempts/${graded.attemptId}/result`,
      redirectToTeacherReview: `/teacher/attempts/${graded.attemptId}`,
    },
    { status: 201 }
  );
}
