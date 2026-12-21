import { prisma } from "@/lib/db/prisma";
import { deleteUploadedStorageFile, listDraftStorageEntries } from "./index";

/**
 * Dọn dẹp các file đề nháp (draft-*) mồ côi do giáo viên upload giữa chừng rồi bỏ wizard,
 * chỉ xóa file đã tồn tại lâu hơn maxAgeMs VÀ không còn được bài kiểm tra nào tham chiếu.
 */
export async function sweepExpiredDraftFiles(
  maxAgeMs = 24 * 60 * 60 * 1000
): Promise<{ checkedCount: number; deletedCount: number }> {
  const entries = await listDraftStorageEntries();
  if (entries.length === 0) {
    return { checkedCount: 0, deletedCount: 0 };
  }

  const cutoff = Date.now() - maxAgeMs;
  const expired = entries.filter((e) => e.updatedAtMs < cutoff);
  if (expired.length === 0) {
    return { checkedCount: entries.length, deletedCount: 0 };
  }

  const candidateKeys = expired.map((e) => e.fileKey);
  const referenced = await prisma.exam.findMany({
    where: { sourceFileKey: { in: candidateKeys } },
    select: { sourceFileKey: true },
  });
  const referencedSet = new Set(
    referenced
      .map((r) => r.sourceFileKey)
      .filter((k): k is string => Boolean(k))
  );

  let deletedCount = 0;
  for (const item of expired) {
    if (referencedSet.has(item.fileKey)) continue;
    try {
      await deleteUploadedStorageFile(item.fileKey);
      deletedCount++;
    } catch {
      // Best-effort cleanup
    }
  }

  return { checkedCount: entries.length, deletedCount };
}

const DRAFT_SWEEP_COOLDOWN_MS = 30 * 60 * 1000;
let lastDraftSweepAtMs = 0;

/**
 * Bản có chống gọi dồn (mỗi isolate tối đa 1 lần / 30 phút) để dùng trong after() của route upload,
 * tránh lặp N+1 lời gọi Storage.list() khi giáo viên tải nhiều đề liên tiếp.
 */
export async function sweepExpiredDraftFilesThrottled(
  maxAgeMs = 24 * 60 * 60 * 1000
): Promise<{ checkedCount: number; deletedCount: number; skipped?: boolean }> {
  const now = Date.now();
  if (now - lastDraftSweepAtMs < DRAFT_SWEEP_COOLDOWN_MS) {
    return { checkedCount: 0, deletedCount: 0, skipped: true };
  }
  lastDraftSweepAtMs = now;
  return sweepExpiredDraftFiles(maxAgeMs);
}
