import { prisma } from "@/lib/db/prisma";
import {
  hasStorageObjectPrefix,
  isOwnedDraftSourceKey,
  parseAndValidateStorageKey,
  StoragePartition,
} from "@/lib/storage";

async function verifyQuestionMediaPartition(params: {
  userId: string;
  isAdmin: boolean;
  partition: Extract<StoragePartition, "audio" | "question-images">;
  keys: Array<string | null | undefined>;
  existingKeys?: Iterable<string>;
  invalidKeyMessage: string;
  forbiddenKeyMessage: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const uniqueKeys = Array.from(
    new Set(
      params.keys
        .map((k) => (typeof k === "string" ? k.trim() : ""))
        .filter(Boolean)
    )
  );
  if (uniqueKeys.length === 0) return { ok: true };

  for (const key of uniqueKeys) {
    if (!parseAndValidateStorageKey(key, [params.partition])) {
      return { ok: false, error: params.invalidKeyMessage, status: 400 };
    }
  }

  if (params.isAdmin) return { ok: true };

  const existingSet = new Set(params.existingKeys || []);
  const foreignCandidates = uniqueKeys.filter(
    (k) =>
      !hasStorageObjectPrefix(k, params.partition, `${params.userId}/`) &&
      !existingSet.has(k)
  );
  if (foreignCandidates.length === 0) return { ok: true };

  const ownershipFilter = {
    OR: [
      { creatorId: params.userId },
      { collaborators: { some: { teacherId: params.userId } } },
    ],
  };

  let ownedValues: Array<string | null> = [];
  if (params.partition === "audio") {
    const rows = await prisma.question.findMany({
      where: {
        audioFileKey: { in: foreignCandidates },
        exam: ownershipFilter,
      },
      select: { audioFileKey: true },
    });
    ownedValues = rows.map((r) => r.audioFileKey);
  } else {
    const rows = await prisma.question.findMany({
      where: {
        imageFileKey: { in: foreignCandidates },
        exam: ownershipFilter,
      },
      select: { imageFileKey: true },
    });
    ownedValues = rows.map((r) => r.imageFileKey);
  }

  const ownedSet = new Set(
    ownedValues.filter((k): k is string => Boolean(k))
  );
  if (foreignCandidates.some((k) => !ownedSet.has(k))) {
    return { ok: false, error: params.forbiddenKeyMessage, status: 403 };
  }

  return { ok: true };
}

/**
 * Xác thực mọi khóa tệp đính kèm đề thi (tệp nguồn, audio, ảnh) đều hợp lệ,
 * không vượt phân vùng lưu trữ (cấm tham chiếu order-bills) và thuộc quyền sở hữu của giảng viên.
 */
export async function verifyTeacherExamAssetKeys(params: {
  userId: string;
  role: string;
  sourceFileKey?: string | null;
  audioKeys: Array<string | null | undefined>;
  imageKeys: Array<string | null | undefined>;
  existingSourceFileKey?: string | null;
  existingAudioKeys?: Iterable<string>;
  existingImageKeys?: Iterable<string>;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const isAdmin = params.role === "ADMIN";
  const sourceKey = params.sourceFileKey?.trim() || null;

  if (sourceKey) {
    if (!parseAndValidateStorageKey(sourceKey, ["exams"])) {
      return {
        ok: false,
        error: "Khóa tệp nguồn bài kiểm tra không hợp lệ.",
        status: 400,
      };
    }

    if (
      !isAdmin &&
      sourceKey !== (params.existingSourceFileKey || null) &&
      !isOwnedDraftSourceKey(sourceKey, params.userId, params.role)
    ) {
      const ownedExam = await prisma.exam.findFirst({
        where: {
          sourceFileKey: sourceKey,
          OR: [
            { creatorId: params.userId },
            { collaborators: { some: { teacherId: params.userId } } },
          ],
        },
        select: { id: true },
      });
      if (!ownedExam) {
        return {
          ok: false,
          error: "Bạn không có quyền sử dụng tệp nguồn bài kiểm tra này.",
          status: 403,
        };
      }
    }
  }

  const audioCheck = await verifyQuestionMediaPartition({
    userId: params.userId,
    isAdmin,
    partition: "audio",
    keys: params.audioKeys,
    existingKeys: params.existingAudioKeys,
    invalidKeyMessage: "Khóa file nghe không hợp lệ.",
    forbiddenKeyMessage: "Bạn không có quyền sử dụng file nghe không thuộc về mình.",
  });
  if (!audioCheck.ok) return audioCheck;

  const imageCheck = await verifyQuestionMediaPartition({
    userId: params.userId,
    isAdmin,
    partition: "question-images",
    keys: params.imageKeys,
    existingKeys: params.existingImageKeys,
    invalidKeyMessage: "Khóa ảnh câu hỏi không hợp lệ.",
    forbiddenKeyMessage: "Bạn không có quyền sử dụng ảnh câu hỏi không thuộc về mình.",
  });
  if (!imageCheck.ok) return imageCheck;

  return { ok: true };
}
