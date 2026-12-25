import crypto from "crypto";
import { after, NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { DisplayMode, ExamStatus, RevealMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { generateShareCode } from "@/lib/auth/password";
import { getAppSettings, getStartOfTodayVietnamUtc } from "@/lib/app-settings";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";
import { buildQuestionCreateData, questionInputSchema, resolveValidatedSections, sectionInputSchema } from "@/lib/exam-payload";
import { ChoiceLabel, MAX_QUESTIONS_PER_FILE, validateParsedQuestion } from "@/lib/parsers/types";
import { sanitizeExamCoverInput } from "@/lib/exam-cover";
import { verifyTeacherExamAssetKeys } from "@/lib/exam-assets";
import { sendNewExamPublishedEmails } from "@/lib/email";
import { resolveDefaultExamModes } from "@/lib/exam-meta";

const createExamSchema = z
  .object({
    title: z.string().trim().min(2, "Vui lòng nhập tên bài kiểm tra."),
    subject: z.string().trim().min(1).default("Tiếng Anh"),
    language: z.string().trim().min(1).optional(),
    description: z.string().optional().default(""),
    coverImageUrl: z.string().max(600000).nullable().optional(),
    durationMinutes: z.number().int().min(1).max(300).default(120),
    maxAttempts: z.number().int().min(1).max(50).default(3),
    displayMode: z.nativeEnum(DisplayMode).default(DisplayMode.ALL_IN_ONE),
    revealMode: z.nativeEnum(RevealMode).optional(),
    shuffleQuestions: z.boolean().default(false),
    shuffleChoices: z.boolean().default(false),
    allowPremiumShuffle: z.boolean().default(false),
    antiCheatMode: z.enum(["WARN_ONLY", "AUTO_SUBMIT_3", "OFF"]).optional(),
    blockCopyPaste: z.boolean().default(true),
    isMiniTest: z.boolean().default(false),
    openAt: z.string().nullable().optional(),
    closeAt: z.string().nullable().optional(),
    status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED"),
    allowedClassIds: z.array(z.string()).default([]),
    allowedStudentIds: z.array(z.string()).default([]),
    sourceFileName: z.string().nullable().optional(),
    sourceFileType: z.string().nullable().optional(),
    sourceFileKey: z.string().nullable().optional(),
    sourceFileSize: z.number().int().nullable().optional(),
    uploadDraftId: z.string().trim().min(1).max(120).nullable().optional(),
    sections: z.array(sectionInputSchema).optional(),
    questions: z
      .array(questionInputSchema)
      .min(1, "Bài kiểm tra cần có ít nhất 1 câu hỏi hợp lệ.")
      .max(
        MAX_QUESTIONS_PER_FILE,
        `Bài kiểm tra chỉ hỗ trợ tối đa ${MAX_QUESTIONS_PER_FILE} câu hỏi.`
      ),
  })
  .superRefine((data, ctx) => {
    if (
      data.allowedClassIds.length === 0 &&
      data.allowedStudentIds.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Vui lòng chọn ít nhất 1 lớp hoặc học sinh được giao bài (áp dụng cho cả bản nháp và xuất bản).",
      });
    }
  });

export async function GET() {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const isAdmin = guard.user.role === "ADMIN";
  const exams = await prisma.exam.findMany({
    where: isAdmin
      ? { deletedAt: null }
      : {
          deletedAt: null,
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
      sections: { orderBy: { orderIndex: "asc" } },
      _count: {
        select: {
          questions: true,
          attempts: {
            where: { deletedAt: null, student: { isTestAccount: false } },
          },
        },
      },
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
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu bài kiểm tra không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const coverCheck = sanitizeExamCoverInput(d.coverImageUrl);
    if (!coverCheck.valid) {
      return NextResponse.json(
        { error: "Ảnh bìa bài kiểm tra không hợp lệ. Chỉ chấp nhận PNG, JPG, WebP hoặc mẫu có sẵn." },
        { status: 400 }
      );
    }
    const settings = await getAppSettings();
    if (
      settings.premiumEnabled &&
      guard.user.role === "TEACHER" &&
      !guard.user.isPremium
    ) {
      const startToday = getStartOfTodayVietnamUtc();
      const todayCount = await prisma.exam.count({
        where: {
          creatorId: guard.user.id,
          createdAt: { gte: startToday },
        },
      });
      if (todayCount >= settings.freeTeacherMaxUploadsPerDay) {
        return NextResponse.json(
          {
            error: `Chế độ Premium đang bật: tài khoản giáo viên miễn phí chỉ được tạo tối đa ${settings.freeTeacherMaxUploadsPerDay} bài kiểm tra mỗi ngày.`,
          },
          { status: 403 }
        );
      }
    }

    const openAt = d.openAt ? new Date(d.openAt) : null;
    const closeAt = d.closeAt ? new Date(d.closeAt) : null;
    if (openAt && closeAt && closeAt <= openAt) {
      return NextResponse.json(
        { error: "Thời gian đóng bài phải sau thời gian mở bài." },
        { status: 400 }
      );
    }

    for (let i = 0; i < d.questions.length; i++) {
      const q = d.questions[i];
      const semantic = validateParsedQuestion(
        {
          index: i + 1,
          sourceLabel: `Câu ${i + 1}`,
          questionType: q.questionType,
          content: q.content,
          choices: q.choices.map((c) => ({
            label: c.label as ChoiceLabel,
            content: c.content,
          })),
          correctOption: (q.correctOption as ChoiceLabel | null) ?? null,
          essaySubtype: q.essaySubtype,
          essayPromptHint: q.essayPromptHint || undefined,
          essaySampleAnswer: q.essaySampleAnswer || undefined,
          essayAcceptableAnswers: q.essayAcceptableAnswers || [],
          matchingPairs: q.matchingPairs || [],
          audioFileKey: q.audioFileKey || null,
          audioFileName: q.audioFileName || null,
          imageFileKey: q.imageFileKey || null,
          imageFileName: q.imageFileName || null,
          explanation: q.explanation || "",
        },
        { requireListeningAudio: d.status === "PUBLISHED" }
      );
      if (semantic.errors.length > 0) {
        return NextResponse.json(
          { error: semantic.errors[0] },
          { status: 400 }
        );
      }
    }

    const resolvedSections = resolveValidatedSections({
      questions: d.questions,
      sectionsInput: d.sections,
    });
    if (!resolvedSections.ok) {
      return NextResponse.json(
        { error: resolvedSections.error },
        { status: 400 }
      );
    }

    const assetCheck = await verifyTeacherExamAssetKeys({
      userId: guard.user.id,
      role: guard.user.role,
      sourceFileKey: d.sourceFileKey,
      audioKeys: d.questions.map((q) => q.audioFileKey),
      imageKeys: d.questions.map((q) => q.imageFileKey),
    });
    if (!assetCheck.ok) {
      return NextResponse.json(
        { error: assetCheck.error },
        { status: assetCheck.status }
      );
    }

    if (guard.user.role === "TEACHER" && d.allowedClassIds.length > 0) {
      const uniqueTargetClassIds = Array.from(new Set(d.allowedClassIds));
      const ownedClassCount = await prisma.class.count({
        where: {
          id: { in: uniqueTargetClassIds },
          teacherId: guard.user.id,
        },
      });
      if (ownedClassCount < uniqueTargetClassIds.length) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ có thể giao bài kiểm tra cho lớp học phần do mình phụ trách.",
          },
          { status: 403 }
        );
      }
    }

    const uniqueClassIds = Array.from(new Set(d.allowedClassIds));
    const uniqueStudentIds = Array.from(new Set(d.allowedStudentIds));
    const targetClasses =
      uniqueClassIds.length > 0
        ? await prisma.class.findMany({
            where: { id: { in: uniqueClassIds } },
            select: { id: true, code: true, name: true },
          })
        : [];

    if (d.status === "PUBLISHED") {
      const activeTargetedStudents =
        uniqueStudentIds.length > 0
          ? await prisma.user.count({
              where: {
                id: { in: uniqueStudentIds },
                role: "STUDENT",
                status: "ACTIVE",
              },
            })
          : 0;
      if (uniqueClassIds.length > 0 && targetClasses.length < uniqueClassIds.length) {
        return NextResponse.json(
          { error: "Một hoặc nhiều lớp học phần được chọn không còn tồn tại." },
          { status: 400 }
        );
      }
      if (uniqueClassIds.length === 0 && activeTargetedStudents === 0) {
        return NextResponse.json(
          {
            error:
              "Vui lòng chọn ít nhất 1 lớp học phần hoặc 1 sinh viên đang hoạt động (ACTIVE) để xuất bản bài kiểm tra.",
          },
          { status: 400 }
        );
      }
    }

    const resolvedLanguage = d.language || d.subject || "Tiếng Anh";
    const defaultModes = resolveDefaultExamModes({
      selectedClasses: targetClasses,
      language: resolvedLanguage,
      revealMode: d.revealMode,
      isMiniTest: d.isMiniTest,
    });
    const resolvedRevealMode = d.revealMode ?? defaultModes.revealMode;
    const resolvedAntiCheatMode = d.antiCheatMode ?? defaultModes.antiCheatMode;

    let shareCode = generateShareCode(8);
    let shareCodeFree = false;
    for (let i = 0; i < 20; i++) {
      const exists = await prisma.exam.findUnique({ where: { shareCode } });
      if (!exists) {
        shareCodeFree = true;
        break;
      }
      shareCode = generateShareCode(8);
    }
    if (!shareCodeFree) {
      return NextResponse.json(
        { error: "Không thể sinh mã bài duy nhất lúc này, vui lòng thử lại." },
        { status: 500 }
      );
    }

    const exam = await prisma.$transaction(async (tx) => {
      // Chống xuất bản trùng khi giáo viên tiếp tục từ bản nháp Upload đề
      if (d.uploadDraftId) {
        const lockedDrafts = await tx.$queryRaw<
          Array<{ id: string; teacherId: string; publishedExamId: string | null }>
        >`
          SELECT "id", "teacherId", "publishedExamId"
          FROM "ExamUploadDraft"
          WHERE "id" = ${d.uploadDraftId}
          FOR UPDATE
        `;
        const draftRow = lockedDrafts[0];
        if (draftRow) {
          if (draftRow.teacherId !== guard.user.id && guard.user.role !== "ADMIN") {
            throw new Error("UPLOAD_DRAFT_FORBIDDEN");
          }
          if (draftRow.publishedExamId) {
            const alreadyExam = await tx.exam.findFirst({
              where: { id: draftRow.publishedExamId, deletedAt: null },
              include: {
                allowedClasses: {
                  include: { class: { select: { id: true, code: true, name: true } } },
                },
                sections: { orderBy: { orderIndex: "asc" } },
                _count: { select: { questions: true } },
              },
            });
            if (alreadyExam) {
              return alreadyExam;
            }
          }
        }
      }

      const createdExam = await tx.exam.create({
        data: {
          title: d.title,
          subject: d.subject,
          language: resolvedLanguage,
          description: d.description || null,
          coverImageUrl: coverCheck.value ?? null,
          creatorId: guard.user.id,
          durationMinutes: d.durationMinutes,
          maxAttempts: d.maxAttempts,
          displayMode: d.displayMode,
          revealMode: resolvedRevealMode,
          shuffleQuestions: d.shuffleQuestions,
          shuffleChoices: d.shuffleChoices,
          allowPremiumShuffle: d.allowPremiumShuffle,
          antiCheatMode: resolvedAntiCheatMode,
          blockCopyPaste: d.blockCopyPaste,
          isMiniTest: d.isMiniTest,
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
            create: Array.from(new Set(d.allowedStudentIds)).map(
              (studentId) => ({
                studentId,
              })
            ),
          },
        },
      });

      const sectionIdByType = new Map<string, string>();
      for (const sec of resolvedSections.sections) {
        const createdSec = await tx.examSection.create({
          data: {
            examId: createdExam.id,
            type: sec.type,
            title: sec.title,
            instructions: sec.instructions,
            orderIndex: sec.orderIndex,
            points: sec.points,
          },
        });
        sectionIdByType.set(sec.type, createdSec.id);
      }

      // Tạo hàng loạt toàn bộ câu hỏi và lựa chọn trong 2 lệnh createMany thay vì vòng lặp N+1 (giảm từ ~1.000 xuống 2 query)
      const questionRowsToCreate: Array<
        ReturnType<typeof buildQuestionCreateData> & { id: string }
      > = [];
      const choiceRowsToCreate: Array<{
        questionId: string;
        label: string;
        content: string;
        isCorrect: boolean;
        orderIndex: number;
      }> = [];

      for (let i = 0; i < d.questions.length; i++) {
        const q = d.questions[i];
        const sectionId = sectionIdByType.get(q.questionType)!;
        const questionId = crypto.randomUUID();
        questionRowsToCreate.push({
          id: questionId,
          ...buildQuestionCreateData({
            examId: createdExam.id,
            orderIndex: i + 1,
            sectionId,
            q,
          }),
        });

        if (
          (q.questionType === "MULTIPLE_CHOICE" ||
            q.questionType === "READING" ||
            q.questionType === "LISTENING") &&
          q.choices.length > 0
        ) {
          for (let cIdx = 0; cIdx < q.choices.length; cIdx++) {
            const c = q.choices[cIdx];
            choiceRowsToCreate.push({
              questionId,
              label: c.label,
              content: c.content.trim(),
              isCorrect: c.label === q.correctOption,
              orderIndex: cIdx,
            });
          }
        }
      }

      if (questionRowsToCreate.length > 0) {
        await tx.question.createMany({ data: questionRowsToCreate });
      }
      if (choiceRowsToCreate.length > 0) {
        await tx.choice.createMany({ data: choiceRowsToCreate });
      }

      if (d.uploadDraftId) {
        await tx.examUploadDraft.updateMany({
          where: {
            id: d.uploadDraftId,
            ...(guard.user.role === "ADMIN" ? {} : { teacherId: guard.user.id }),
          },
          data: { publishedExamId: createdExam.id },
        });
      }

      return tx.exam.findUniqueOrThrow({
        where: { id: createdExam.id },
        include: {
          allowedClasses: {
            include: { class: { select: { id: true, code: true, name: true } } },
          },
          sections: { orderBy: { orderIndex: "asc" } },
          _count: { select: { questions: true } },
        },
      });
    }, { maxWait: 10_000, timeout: 20_000 });

  if (d.status !== "DRAFT") {
    revalidateCacheTagsNow(
      CACHE_TAGS.homePublic,
      CACHE_TAGS.classes,
      CACHE_TAGS.examMeta
    );
  }
    if (d.status === "PUBLISHED") {
      const classIdsForEmail = Array.from(new Set(d.allowedClassIds));
      const studentIdsForEmail = Array.from(new Set(d.allowedStudentIds));
      after(async () => {
        await sendNewExamPublishedEmails({
          examId: exam.id,
          examTitle: exam.title,
          classIds: classIdsForEmail,
          studentIds: studentIdsForEmail,
          maxAttempts: d.maxAttempts,
        }).catch(() => null);
      });
    }
    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: d.status === "PUBLISHED" ? "PUBLISH_EXAM" : "CREATE_DRAFT_EXAM",
      examId: exam.id,
      detail: `${d.status === "PUBLISHED" ? "Xuất bản" : "Lưu nháp"} bài "${
        exam.title
      }" (${d.questions.length} câu)`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({ exam }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UPLOAD_DRAFT_FORBIDDEN") {
      return NextResponse.json(
        { error: "Bạn không có quyền xuất bản từ bản nháp này." },
        { status: 403 }
      );
    }
    console.error("Create exam error:", err);
    return NextResponse.json(
      { error: "Không thể lưu bài kiểm tra. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
