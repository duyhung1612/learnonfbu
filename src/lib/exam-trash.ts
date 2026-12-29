import { prisma } from "@/lib/db/prisma";
import { deleteUploadedStorageFile, parseAndValidateStorageKey } from "@/lib/storage";

export const EXAM_TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getExamPurgeDate(
  deletedAt: Date,
  retentionDays = EXAM_TRASH_RETENTION_DAYS
): Date {
  return new Date(deletedAt.getTime() + retentionDays * DAY_MS);
}

/**
 * Dọn các file gốc / file audio / ảnh câu hỏi không còn bài kiểm tra hoặc câu hỏi nào tham chiếu.
 * Chỉ gọi khi bài kiểm tra bị xóa vĩnh viễn (không gọi khi chuyển vào thùng rác).
 */
export async function cleanupUnusedExamAssets(params: {
  sourceFileKey: string | null;
  audioKeys: string[];
  imageKeys?: string[];
}): Promise<void> {
  if (
    params.sourceFileKey &&
    parseAndValidateStorageKey(params.sourceFileKey, ["exams"])
  ) {
    const refCount = await prisma.exam.count({
      where: { sourceFileKey: params.sourceFileKey },
    });
    if (refCount === 0) {
      await deleteUploadedStorageFile(params.sourceFileKey).catch(() => {});
    }
  }
  for (const aKey of params.audioKeys) {
    if (!parseAndValidateStorageKey(aKey, ["audio"])) continue;
    const refCount = await prisma.question.count({
      where: { audioFileKey: aKey },
    });
    if (refCount === 0) {
      await deleteUploadedStorageFile(aKey).catch(() => {});
    }
  }
  for (const imgKey of params.imageKeys || []) {
    if (!parseAndValidateStorageKey(imgKey, ["question-images"])) continue;
    const refCount = await prisma.question.count({
      where: { imageFileKey: imgKey },
    });
    if (refCount === 0) {
      await deleteUploadedStorageFile(imgKey).catch(() => {});
    }
  }
}

/**
 * Xóa vĩnh viễn các bài kiểm tra đã nằm trong thùng rác quá 30 ngày (mặc định).
 * Lưu ý nghiệp vụ: trong 30 ngày nằm trong thùng rác (`deletedAt != null`),
 * toàn bộ điểm và lượt làm bài của sinh viên vẫn được giữ nguyên để phòng giảng viên khôi phục;
 * chỉ khi hết hạn 30 ngày hoặc giảng viên bấm "Xóa vĩnh viễn" thì bài và dữ liệu liên quan mới bị xóa hẳn.
 */
export async function purgeExpiredTrashedExams(params?: {
  now?: Date;
  retentionDays?: number;
}): Promise<{
  checkedCount: number;
  purgedCount: number;
  purgedTitles: string[];
  cutoffIso: string;
}> {
  const now = params?.now ?? new Date();
  const retentionDays = params?.retentionDays ?? EXAM_TRASH_RETENTION_DAYS;
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);

  const expiredExams = await prisma.exam.findMany({
    where: {
      deletedAt: { not: null, lte: cutoff },
    },
    select: {
      id: true,
      title: true,
      sourceFileKey: true,
      questions: { select: { audioFileKey: true, imageFileKey: true } },
    },
    take: 50,
    orderBy: { deletedAt: "asc" },
  });

  if (expiredExams.length === 0) {
    return {
      checkedCount: 0,
      purgedCount: 0,
      purgedTitles: [],
      cutoffIso: cutoff.toISOString(),
    };
  }

  let purgedCount = 0;
  const purgedTitles: string[] = [];

  for (const exam of expiredExams) {
    const audioKeys = Array.from(
      new Set(
        exam.questions
          .map((q) => q.audioFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    const imageKeys = Array.from(
      new Set(
        exam.questions
          .map((q) => q.imageFileKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    await prisma.exam.delete({ where: { id: exam.id } });
    await cleanupUnusedExamAssets({
      sourceFileKey: exam.sourceFileKey,
      audioKeys,
      imageKeys,
    });
    purgedCount++;
    purgedTitles.push(exam.title);
  }

  return {
    checkedCount: expiredExams.length,
    purgedCount,
    purgedTitles,
    cutoffIso: cutoff.toISOString(),
  };
}
