import { prisma } from "@/lib/db/prisma";
import {
  deleteUploadedStorageFile,
  listDraftStorageEntries,
  parseAndValidateStorageKey,
} from "./index";

function extractReferencedDraftFolders(
  keys: Array<string | null>
): Set<string> {
  const folders = new Set<string>();
  for (const key of keys) {
    if (!key) continue;
    const parsed = parseAndValidateStorageKey(key, ["exams"]);
    if (!parsed) continue;
    const segments = parsed.objectKey.split("/");
    if (segments.length >= 2 && segments[1].startsWith("draft-")) {
      folders.add(segments[1]);
    }
  }
  return folders;
}

/**
 * Dọn dẹp các file đề nháp (draft-*) mồ côi do giảng viên upload giữa chừng rồi bỏ wizard,
 * chỉ xóa file đã tồn tại lâu hơn maxAgeMs VÀ không còn được bài kiểm tra nào tham chiếu.
 * Truy vấn danh sách thư mục đã gắn với đề thi trước để bỏ qua, tránh gọi Storage.list() lặp N+1 lần.
 */
export async function sweepExpiredDraftFiles(
  maxAgeMs = 24 * 60 * 60 * 1000
): Promise<{ checkedCount: number; deletedCount: number }> {
  const [referencedExams, referencedDrafts] = await Promise.all([
    prisma.exam.findMany({
      where: { sourceFileKey: { not: null } },
      select: { sourceFileKey: true },
    }),
    prisma.examUploadDraft.findMany({
      where: { publishedExamId: null, sourceFileKey: { not: null } },
      select: { sourceFileKey: true },
    }),
  ]);
  const referencedKeys = [
    ...referencedExams.map((r) => r.sourceFileKey),
    ...referencedDrafts.map((r) => r.sourceFileKey),
  ].filter((k): k is string => Boolean(k));
  const referencedSet = new Set(referencedKeys);
  const excludeFolders = extractReferencedDraftFolders(referencedKeys);

  const entries = await listDraftStorageEntries({
    excludeFolders,
    excludeKeys: referencedSet,
  });
  if (entries.length === 0) {
    return { checkedCount: 0, deletedCount: 0 };
  }

  const cutoff = Date.now() - maxAgeMs;
  const expired = entries.filter((e) => e.updatedAtMs < cutoff);
  if (expired.length === 0) {
    return { checkedCount: entries.length, deletedCount: 0 };
  }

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
 * tránh lặp N+1 lời gọi Storage.list() khi giảng viên tải nhiều đề liên tiếp.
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
