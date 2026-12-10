import JSZip from "jszip";

export const MAX_ZIP_ENTRIES = 1000;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB
export const MAX_SINGLE_ZIP_ENTRY_BYTES = 20 * 1024 * 1024; // 20 MB

async function measureEntryDecompressedBytes(
  entry: JSZip.JSZipObject,
  remainingBudget: number
): Promise<number> {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    let settled = false;
    const stream = entry.nodeStream("nodebuffer");
    stream
      .on("data", (chunk: Buffer) => {
        if (settled) return;
        bytes += chunk.byteLength;
        if (bytes > remainingBudget || bytes > MAX_SINGLE_ZIP_ENTRY_BYTES) {
          settled = true;
          stream.pause();
          const destroyable = stream as { destroy?: () => void };
          if (typeof destroyable.destroy === "function") {
            destroyable.destroy();
          }
          reject(new Error("ZIP_BOMB_LIMIT"));
        }
      })
      .on("end", () => {
        if (!settled) {
          settled = true;
          resolve(bytes);
        }
      })
      .on("error", (err: Error) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
  });
}

/**
 * Kiểm tra an toàn cấu trúc ZIP (.xlsx / .docx / .pptx) trước khi đưa vào parser XML:
 * - Chặn Zip Slip (entry chứa `..`, đường dẫn tuyệt đối hoặc `\0`)
 * - Giới hạn số lượng tệp con (MAX_ZIP_ENTRIES)
 * - Đo kích thước giải nén thực tế theo luồng để chặn Zip Bomb ngay khi vượt 30 MB
 */
export async function validateZipBufferSafety(
  buffer: Buffer
): Promise<
  | { ok: true; zip: JSZip; entryCount: number; totalUncompressedBytes: number }
  | { ok: false; error: string }
> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      ok: false,
      error: "Không thể giải nén cấu trúc ZIP của tệp. Vui lòng kiểm tra định dạng tệp.",
    };
  }

  const entries = Object.values(zip.files);
  if (entries.length === 0) {
    return { ok: false, error: "Tệp nén không chứa dữ liệu hợp lệ." };
  }
  if (entries.length > MAX_ZIP_ENTRIES) {
    return {
      ok: false,
      error: `Tệp chứa quá nhiều thành phần (${entries.length}), vượt giới hạn an toàn ${MAX_ZIP_ENTRIES}.`,
    };
  }

  let declaredTotal = 0;
  for (const entry of entries) {
    const namesToCheck = [entry.name || "", entry.unsafeOriginalName || ""];
    if (
      namesToCheck.some(
        (name) =>
          name.includes("..") ||
          name.startsWith("/") ||
          name.startsWith("\\") ||
          name.includes("\0")
      )
    ) {
      return {
        ok: false,
        error: "Đường dẫn tệp con bên trong tệp nén không hợp lệ.",
      };
    }
    const meta = (entry as { _data?: { uncompressedSize?: number } })._data;
    if (meta && typeof meta.uncompressedSize === "number" && meta.uncompressedSize > 0) {
      declaredTotal += meta.uncompressedSize;
      if (declaredTotal > MAX_ZIP_UNCOMPRESSED_BYTES) {
        return {
          ok: false,
          error:
            "Dung lượng giải nén vượt quá ngưỡng an toàn 30 MB. Vui lòng thu gọn tệp trước khi tải lên.",
        };
      }
    }
  }

  let totalActualBytes = 0;
  for (const entry of entries) {
    if (entry.dir) continue;
    const remaining = MAX_ZIP_UNCOMPRESSED_BYTES - totalActualBytes;
    if (remaining <= 0) {
      return {
        ok: false,
        error:
          "Dung lượng giải nén vượt quá ngưỡng an toàn 30 MB. Vui lòng thu gọn tệp trước khi tải lên.",
      };
    }
    try {
      const entryBytes = await measureEntryDecompressedBytes(entry, remaining);
      totalActualBytes += entryBytes;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      return {
        ok: false,
        error:
          msg === "ZIP_BOMB_LIMIT"
            ? "Dung lượng giải nén thực tế vượt quá ngưỡng an toàn 30 MB (nghi ngờ tệp nén bất thường)."
            : "Tệp nén bị lỗi cấu trúc giải nén. Vui lòng lưu lại tệp chuẩn rồi tải lên lại.",
      };
    }
  }

  return {
    ok: true,
    zip,
    entryCount: entries.length,
    totalUncompressedBytes: totalActualBytes,
  };
}
