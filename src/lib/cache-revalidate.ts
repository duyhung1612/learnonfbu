import { revalidateTag } from "next/cache";
import { CACHE_TAGS, type CacheTagName } from "./cache-tags";

export { CACHE_TAGS, type CacheTagName };

/**
 * Xóa ngay đúng nhóm tag cache cần làm mới sau thao tác Admin/Giảng viên.
 * Dùng { expire: 0 } để cập nhật ngay khi dữ liệu gốc do chủ web/GV vừa sửa đổi.
 * Chỉ import file này trong Server Route Handlers / Server Actions / server libs.
 */
export function revalidateCacheTagsNow(...tags: CacheTagName[]): void {
  const unique = Array.from(new Set(tags));
  for (const tag of unique) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // Bỏ qua nếu đang chạy ngoài ngữ cảnh request Next.js (script/CLI)
    }
  }
}
