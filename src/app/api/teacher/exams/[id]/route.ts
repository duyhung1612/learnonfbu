import crypto from "crypto";
import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { DisplayMode, ExamSectionType, ExamStatus, RevealMode } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageExam } from "@/lib/exam-access";
import { cleanupUnusedExamAssets, getExamPurgeDate } from "@/lib/exam-trash";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";
import {
  buildQuestionCreateData,
  questionInputSchema,
  resolveValidatedSections,
  sectionInputSchema,
} from "@/lib/exam-payload";
import { ChoiceLabel, MAX_QUESTIONS_PER_FILE, validateParsedQuestion } from "@/lib/parsers/types";
import { sanitizeExamCoverInput } from "@/lib/exam-cover";
import { verifyTeacherExamAssetKeys } from "@/lib/exam-assets";
import { assignDriveAssetsToClass } from "@/lib/storage";

const updateExamSchema = z.object({
  title: z.string().trim().min(2).optional(),
  subject: z.string().trim().min(1).optional(),
  language: z.string().trim().min(1).optional(),
  description: z.string().nullable().optional(),
  coverImageUrl: z.string().max(600000).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(300).optional(),
  maxAttempts: z.number().int().min(1).max(50).optional(),
  displayMode: z.nativeEnum(DisplayMode).optional(),
  revealMode: z.nativeEnum(RevealMode).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleChoices: z.boolean().optional(),
  allowPremiumShuffle: z.boolean().optional(),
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
  questions: z
    .array(questionInputSchema)
    .min(1)
    .max(
      MAX_QUESTIONS_PER_FILE,
      `Bài kiểm tra chỉ hỗ trợ tối đa ${MAX_QUESTIONS_PER_FILE} câu hỏi.`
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
  const coverCheck = sanitizeExamCoverInput(d.coverImageUrl);
  if (!coverCheck.valid) {
    return NextResponse.json(
      { error: "Ảnh bìa bài kiểm tra không hợp lệ. Chỉ chấp nhận PNG, JPG, WebP hoặc mẫu có sẵn." },
      { status: 400 }
    );
  }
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
  if (existing.deletedAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra đang ở trong thùng rác. Vui lòng khôi phục trước khi chỉnh sửa." },
      { status: 400 }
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
          "Bài kiểm tra đã có sinh viên làm bài, không thể thay đổi danh sách câu hỏi hoặc thang điểm phần để tránh sai lệch kết quả cũ. Bạn vẫn có thể sửa thông tin cơ bản hoặc nhân bản bài mới.",
      },
      { status: 400 }
    );
  }

  if (existing._count.attempts > 0) {
    const toMinute = (d: Date | string | null | undefined) => {
      if (!d) return null;
      const ms = new Date(d).getTime();
      return Number.isNaN(ms) ? null : Math.floor(ms / 60_000);
    };
    const reqOpenAtMin =
      d.openAt !== undefined ? toMinute(d.openAt) : toMinute(existing.openAt);
    const reqCloseAtMin =
      d.closeAt !== undefined ? toMinute(d.closeAt) : toMinute(existing.closeAt);
    // Thời gian làm bài được phép sửa kể cả khi đã có lượt làm (ôn tập cần tăng giờ);
    // lượt đang làm giữ nguyên hạn cũ, lượt mới dùng thời gian mới.
    const lockedSettingChanged =
      (d.maxAttempts !== undefined && d.maxAttempts !== existing.maxAttempts) ||
      (d.displayMode !== undefined && d.displayMode !== existing.displayMode) ||
      (d.revealMode !== undefined && d.revealMode !== existing.revealMode) ||
      (d.shuffleQuestions !== undefined && d.shuffleQuestions !== existing.shuffleQuestions) ||
      (d.shuffleChoices !== undefined && d.shuffleChoices !== existing.shuffleChoices) ||
      reqOpenAtMin !== toMinute(existing.openAt) ||
      reqCloseAtMin !== toMinute(existing.closeAt);
    if (lockedSettingChanged) {
      return NextResponse.json(
        {
          error:
            "Bài kiểm tra đã có lượt làm bài của sinh viên, đã khóa chỉnh sửa số lượt tối đa, giờ mở/đóng, chế độ hiện đáp án và cài đặt trộn câu/đáp án để đảm bảo công bằng giữa các sinh viên. Thời gian làm bài vẫn sửa được.",
        },
        { status: 400 }
      );
    }
  }

  const prevClasses = existing.allowedClasses.map((c) => c.classId);
  const prevStudents = existing.allowedStudents.map((s) => s.studentId);
  const nextClasses = d.allowedClassIds ?? prevClasses;
  const nextStudents = d.allowedStudentIds ?? prevStudents;
  const nextStatus = d.status ?? existing.status;

  if (
    (d.allowedClassIds !== undefined ||
      d.allowedStudentIds !== undefined ||
      (d.status === "PUBLISHED" && d.status !== existing.status)) &&
    nextClasses.length === 0 &&
    nextStudents.length === 0
  ) {
    return NextResponse.json(
      {
        error:
          "Bài kiểm tra (kể cả bản nháp) cần giao cho ít nhất 1 lớp hoặc sinh viên.",
      },
      { status: 400 }
    );
  }

  const audienceOrStatusChanged =
    (d.status !== undefined && d.status !== existing.status) ||
    (d.allowedClassIds !== undefined &&
      (d.allowedClassIds.length !== prevClasses.length ||
        d.allowedClassIds.some((cid) => !prevClasses.includes(cid)))) ||
    (d.allowedStudentIds !== undefined &&
      (d.allowedStudentIds.length !== prevStudents.length ||
        d.allowedStudentIds.some((sid) => !prevStudents.includes(sid))));

  if (guard.user.role === "TEACHER" && d.allowedClassIds) {
    const prevClassSet = new Set(prevClasses);
    const newlyAddedClassIds = Array.from(new Set(d.allowedClassIds)).filter(
      (cid) => !prevClassSet.has(cid)
    );
    if (newlyAddedClassIds.length > 0) {
      const ownedAddedCount = await prisma.class.count({
        where: {
          id: { in: newlyAddedClassIds },
          teacherId: guard.user.id,
        },
      });
      if (ownedAddedCount < newlyAddedClassIds.length) {
        return NextResponse.json(
          {
            error:
              "Bạn chỉ có thể thêm lớp học phần do mình phụ trách vào bài kiểm tra.",
          },
          { status: 403 }
        );
      }
    }
  }

  if (nextStatus === "PUBLISHED" && audienceOrStatusChanged) {
    const uniqueClassIds = Array.from(new Set(nextClasses));
    const uniqueStudentIds = Array.from(new Set(nextStudents));
    const [validClassCount, activeTargetedStudents] = await Promise.all([
      uniqueClassIds.length > 0
        ? prisma.class.count({
            where: { id: { in: uniqueClassIds } },
          })
        : Promise.resolve(0),
      uniqueStudentIds.length > 0
        ? prisma.user.count({
            where: {
              id: { in: uniqueStudentIds },
              role: "STUDENT",
              status: "ACTIVE",
            },
          })
        : Promise.resolve(0),
    ]);
    if (uniqueClassIds.length > 0 && validClassCount < uniqueClassIds.length) {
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

  if (d.questions) {
    for (let i = 0; i < d.questions.length; i++) {
      const q = d.questions[i];
      const semantic = validateParsedQuestion(
        {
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
          imageFileKey: q.imageFileKey || null,
          imageFileName: q.imageFileName || null,
          explanation: q.explanation || "",
        },
        { requireListeningAudio: nextStatus === "PUBLISHED" }
      );
      if (semantic.errors.length > 0) {
        return NextResponse.json(
          { error: semantic.errors[0] },
          { status: 400 }
        );
      }
    }
  } else if (nextStatus === "PUBLISHED" && existing.status !== "PUBLISHED") {
    const missingAudioIdx = existing.questions.findIndex(
      (q) => q.questionType === "LISTENING" && !q.audioFileKey?.trim()
    );
    if (missingAudioIdx >= 0) {
      return NextResponse.json(
        {
          error: `Câu ${missingAudioIdx + 1}: Câu Nghe chưa gắn file âm thanh (.mp3 / .wav / .m4a).`,
        },
        { status: 400 }
      );
    }
  }

  if (d.questions) {
    const assetCheck = await verifyTeacherExamAssetKeys({
      userId: guard.user.id,
      role: guard.user.role,
      audioKeys: d.questions.map((q) => q.audioFileKey),
      imageKeys: d.questions.map((q) => q.imageFileKey),
      existingAudioKeys: existing.questions
        .map((q) => q.audioFileKey)
        .filter((k): k is string => Boolean(k)),
      existingImageKeys: existing.questions
        .map((q) => q.imageFileKey)
        .filter((k): k is string => Boolean(k)),
    });
    if (!assetCheck.ok) {
      return NextResponse.json(
        { error: assetCheck.error },
        { status: assetCheck.status }
      );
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
        imageFileName: q.imageFileName,
        imageFileKey: q.imageFileKey,
        imageFileSize: q.imageFileSize,
        imageMimeType: q.imageMimeType,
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
            examId: id,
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
    } else if (d.sections && validatedSectionsResult?.ok) {
      // Nếu chỉ chỉnh điểm các phần mà không thay đổi danh sách câu hỏi, cập nhật theo nhóm loại câu (tối đa 5 câu SQL thay vì N câu)
      for (const [qType, nextSectionId] of sectionIdByType.entries()) {
        await tx.question.updateMany({
          where: {
            examId: id,
            questionType: qType as ExamSectionType,
          },
          data: { sectionId: nextSectionId },
        });
      }
    }

    return tx.exam.update({
      where: { id },
      data: {
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.subject !== undefined ? { subject: d.subject } : {}),
        ...(d.language !== undefined ? { language: d.language } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(coverCheck.value !== undefined
          ? { coverImageUrl: coverCheck.value }
          : {}),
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
        ...(d.allowPremiumShuffle !== undefined
          ? { allowPremiumShuffle: d.allowPremiumShuffle }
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
  }, { maxWait: 10_000, timeout: 20_000 });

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
    const oldImageKeys = Array.from(
      new Set(
        existing.questions
          .map((q) => q.imageFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    const nextImageKeySet = new Set(
      d.questions
        .map((q) => q.imageFileKey)
        .filter((k): k is string => Boolean(k))
    );
    await cleanupUnusedExamAssets({
      sourceFileKey: null,
      audioKeys: oldKeys.filter((k) => !nextKeySet.has(k)),
      imageKeys: oldImageKeys.filter((k) => !nextImageKeySet.has(k)),
    });
  }

  if (nextClasses.length > 0 && (d.allowedClassIds || d.questions)) {
    const primaryClass = await prisma.class.findUnique({
      where: { id: nextClasses[0] },
      select: { id: true, code: true },
    });
    if (primaryClass) {
      await assignDriveAssetsToClass({
        storageKeys: [
          existing.sourceFileKey,
          ...(d.questions
            ? d.questions.map((q) => q.audioFileKey)
            : existing.questions.map((q) => q.audioFileKey)),
          ...(d.questions
            ? d.questions.map((q) => q.imageFileKey)
            : existing.questions.map((q) => q.imageFileKey)),
        ],
        classId: primaryClass.id,
        classCode: primaryClass.code,
        entityId: id,
      }).catch((err) =>
        console.error("Assign updated exam Drive assets error:", err)
      );
    }
  }

  if (existing.status !== "DRAFT" || updated.status !== "DRAFT") {
    revalidateCacheTagsNow(
      CACHE_TAGS.homePublic,
      CACHE_TAGS.classes,
      CACHE_TAGS.peerStats,
      CACHE_TAGS.examMeta
    );
  }
  return NextResponse.json({ exam: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  // Quy tắc bảo mật thùng rác: chỉ giảng viên trực tiếp tạo bài mới có quyền xóa/xóa vĩnh viễn bài của mình (Admin không xóa từ đây).
  const guard = await guardApi(["TEACHER"]);
  if (!guard.ok) {
    return NextResponse.json(
      { error: "Chỉ giảng viên tạo bài mới có quyền xóa bài kiểm tra của mình." },
      { status: guard.response.status }
    );
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const permanent = url.searchParams.get("permanent") === "true" || url.searchParams.get("permanent") === "1";

  const examMeta = await prisma.exam.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      shareCode: true,
      creatorId: true,
      deletedAt: true,
      sourceFileKey: true,
      questions: { select: { audioFileKey: true, imageFileKey: true } },
      _count: { select: { attempts: true } },
    },
  });

  if (!examMeta) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra." },
      { status: 404 }
    );
  }

  if (examMeta.creatorId !== guard.user.id) {
    return NextResponse.json(
      { error: "Chỉ giảng viên trực tiếp tạo bài kiểm tra mới có quyền xóa bài này." },
      { status: 403 }
    );
  }

  if (permanent) {
    if (!examMeta.deletedAt) {
      return NextResponse.json(
        { error: "Bài phải được chuyển vào thùng rác trước khi xóa vĩnh viễn." },
        { status: 400 }
      );
    }

    await prisma.exam.delete({ where: { id } });

    const audioKeys = Array.from(
      new Set(
        examMeta.questions
          .map((q) => q.audioFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    const imageKeys = Array.from(
      new Set(
        examMeta.questions
          .map((q) => q.imageFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    await cleanupUnusedExamAssets({
      sourceFileKey: examMeta.sourceFileKey,
      audioKeys,
      imageKeys,
    });

    if (!examMeta.deletedAt) {
      revalidateCacheTagsNow(
        CACHE_TAGS.homePublic,
        CACHE_TAGS.classes,
        CACHE_TAGS.peerStats
      );
    }
    recordAccessLogAsync({
      userId: guard.user.id,
      username: guard.user.username,
      action: "EXAM_PERMANENT_DELETE",
      detail: `Xóa vĩnh viễn bài "${examMeta.title}" (${examMeta.shareCode}, ${examMeta._count.attempts} lượt làm) khỏi thùng rác.`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({ ok: true, permanent: true });
  }

  if (examMeta.deletedAt) {
    return NextResponse.json(
      { error: "Bài kiểm tra này đã nằm trong thùng rác." },
      { status: 400 }
    );
  }

  // Xóa mềm: đưa vào thùng rác 30 ngày. Ẩn khỏi sinh viên ngay nhưng giữ nguyên điểm và lượt làm bài cũ tới khi xóa vĩnh viễn.
  const now = new Date();
  await prisma.exam.update({
    where: { id },
    data: {
      deletedAt: now,
      deletedById: guard.user.id,
    },
  });

  const purgeAt = getExamPurgeDate(now);
  revalidateCacheTagsNow(
    CACHE_TAGS.homePublic,
    CACHE_TAGS.classes,
    CACHE_TAGS.peerStats,
    CACHE_TAGS.examMeta
  );
  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    examId: examMeta.id,
    action: "EXAM_MOVE_TO_TRASH",
    detail: `Đưa bài "${examMeta.title}" (${examMeta.shareCode}, giữ ${examMeta._count.attempts} lượt làm) vào thùng rác 30 ngày.`,
    ...extractClientIpInfo(request),
  });

  return NextResponse.json({
    ok: true,
    deletedAt: now.toISOString(),
    purgeAt: purgeAt.toISOString(),
  });
}
