import crypto from "crypto";
import path from "path";
import { XMLParser } from "fast-xml-parser";
import { validateZipBufferSafety } from "@/lib/parsers/zip-safety";
import { isZipMagicBytes } from "@/lib/parsers/file-signatures";
import {
  MAX_EXTERNAL_SLIDE_IMAGE_BYTES,
  MAX_EXTERNAL_SLIDE_IMAGES_PER_DECK,
  MAX_INLINE_IMAGE_BYTES,
  MAX_PPTX_SLIDES,
  MAX_TOTAL_EXTERNAL_SLIDE_IMAGES_BYTES,
  MAX_TOTAL_INLINE_IMAGES_BYTES,
  type RenderedSlide,
  type RenderedSlideBlock,
  type RenderedSlideDeck,
  type SlideParagraph,
  type SlideTextRun,
} from "./types";
import { normalizeSlideBlocksForDisplay } from "./slide-layout";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: false,
  parseTagValue: false,
});

function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function collectText(node: unknown): string {
  if (node === null || node === undefined) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node === "object" && "#text" in (node as Record<string, unknown>)) {
    return String((node as Record<string, unknown>)["#text"] ?? "");
  }
  return "";
}

function normalizeSafeHexColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  return null;
}

function resolveZipTargetPath(baseDir: string, target: string): string {
  const cleanTarget = target.replace(/\\/g, "/");
  if (cleanTarget.startsWith("/")) {
    return cleanTarget.replace(/^\/+/, "");
  }
  return path.posix.normalize(`${baseDir}/${cleanTarget}`);
}

function getMediaInfo(filePath: string): { mime: string; ext: string } | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return { mime: "image/png", ext: "png" };
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (lower.endsWith(".gif")) return { mime: "image/gif", ext: "gif" };
  if (lower.endsWith(".webp")) return { mime: "image/webp", ext: "webp" };
  return null;
}

function parseRelsMap(
  relsXml: string | null | undefined
): Map<string, { type: string; target: string }> {
  const map = new Map<string, { type: string; target: string }>();
  if (!relsXml) return map;
  try {
    const doc = xmlParser.parse(relsXml) as Record<string, unknown>;
    const rels = doc["Relationships"] as Record<string, unknown> | undefined;
    for (const rel of toArray(rels?.["Relationship"])) {
      if (!rel || typeof rel !== "object") continue;
      const r = rel as Record<string, unknown>;
      const id = String(r["@_Id"] || "");
      const type = String(r["@_Type"] || "");
      const target = String(r["@_Target"] || "");
      if (id && target) {
        map.set(id, { type, target });
      }
    }
  } catch {
    // Ignore malformed rels
  }
  return map;
}

function parseParagraphsFromTxBody(
  txBody: unknown,
  role: "title" | "subtitle" | "body"
): SlideParagraph[] {
  if (!txBody || typeof txBody !== "object") return [];
  const body = txBody as Record<string, unknown>;
  const paragraphs: SlideParagraph[] = [];

  for (const pRaw of toArray(body["a:p"])) {
    if (!pRaw || typeof pRaw !== "object") continue;
    const p = pRaw as Record<string, unknown>;
    const pPr = p["a:pPr"] as Record<string, unknown> | undefined;
    const lvlRaw = pPr?.["@_lvl"];
    const bulletLevel =
      lvlRaw !== undefined && Number.isFinite(Number(lvlRaw))
        ? Math.min(4, Math.max(0, Number(lvlRaw)))
        : undefined;
    const algnRaw = String(pPr?.["@_algn"] || "");
    const align: "l" | "c" | "r" | undefined =
      algnRaw === "ctr"
        ? "c"
        : algnRaw === "r"
        ? "r"
        : algnRaw === "l"
        ? "l"
        : undefined;

    const runs: SlideTextRun[] = [];
    for (const rRaw of toArray(p["a:r"])) {
      if (!rRaw || typeof rRaw !== "object") continue;
      const r = rRaw as Record<string, unknown>;
      const text = collectText(r["a:t"]);
      if (!text) continue;
      const rPr = r["a:rPr"] as Record<string, unknown> | undefined;
      const bold = rPr?.["@_b"] === "1" || rPr?.["@_b"] === "true";
      const italic = rPr?.["@_i"] === "1" || rPr?.["@_i"] === "true";
      runs.push({
        text,
        ...(bold ? { bold: true } : {}),
        ...(italic ? { italic: true } : {}),
      });
    }
    for (const fldRaw of toArray(p["a:fld"])) {
      if (!fldRaw || typeof fldRaw !== "object") continue;
      const text = collectText((fldRaw as Record<string, unknown>)["a:t"]);
      if (text) runs.push({ text });
    }

    const joined = runs.map((r) => r.text).join("").trim();
    if (!joined) continue;

    const hasBulletNone = pPr?.["a:buNone"] !== undefined;
    paragraphs.push({
      runs,
      ...(role === "body" && !hasBulletNone && pPr?.["a:buChar"] !== undefined
        ? { bulletLevel: bulletLevel ?? 0 }
        : bulletLevel !== undefined && bulletLevel > 0
        ? { bulletLevel }
        : {}),
      ...(role === "title" ? { isHeading: true } : {}),
      ...(align ? { align } : {}),
    });
  }

  return paragraphs;
}

function extractPlainTextFromTxBody(txBody: unknown): string {
  const paras = parseParagraphsFromTxBody(txBody, "body");
  return paras
    .map((p) => p.runs.map((r) => r.text).join("").trim())
    .filter(Boolean)
    .join(" ");
}

function extractSlideBgHex(sld: Record<string, unknown>): string | null {
  const cSld = sld["p:cSld"] as Record<string, unknown> | undefined;
  const bg = cSld?.["p:bg"] as Record<string, unknown> | undefined;
  const bgPr = bg?.["p:bgPr"] as Record<string, unknown> | undefined;
  const solidFill = bgPr?.["a:solidFill"] as Record<string, unknown> | undefined;
  const srgb = solidFill?.["a:srgbClr"] as Record<string, unknown> | undefined;
  return normalizeSafeHexColor(srgb?.["@_val"]);
}

export interface ExtractedSlideImage {
  placeholderId: string;
  sha256: string;
  buffer: Buffer;
  mimeType: string;
  ext: string;
  firstSlideNumber: number;
  imageIndex: number;
  alt: string;
}

interface PositionedBlock {
  x: number;
  y: number;
  order: number;
  block: RenderedSlideBlock;
}

async function collectSlideVisualBlocks(params: {
  node: unknown;
  slideNumber: number;
  out: PositionedBlock[];
  counter: { idx: number };
  slideRels: Map<string, { type: string; target: string }>;
  slideBaseDir: string;
  readZipBuffer: (zipPath: string) => Promise<Buffer | null>;
  imageBudget: {
    inlineUsedBytes: number;
    externalUsedBytes: number;
    skippedCount: number;
    externalBySha: Map<string, ExtractedSlideImage>;
    extractedImages: ExtractedSlideImage[];
  };
}) {
  if (!params.node || typeof params.node !== "object") return;
  const obj = params.node as Record<string, unknown>;

  for (const spRaw of toArray(obj["p:sp"])) {
    if (!spRaw || typeof spRaw !== "object") continue;
    const sp = spRaw as Record<string, unknown>;
    const nvSpPr = sp["p:nvSpPr"] as Record<string, unknown> | undefined;
    const nvPr = nvSpPr?.["p:nvPr"] as Record<string, unknown> | undefined;
    const ph = nvPr?.["p:ph"] as Record<string, unknown> | undefined;
    const phType = String(ph?.["@_type"] || "");

    if (phType === "sldNum" || phType === "dt") continue;

    const spPr = sp["p:spPr"] as Record<string, unknown> | undefined;
    const xfrm = spPr?.["a:xfrm"] as Record<string, unknown> | undefined;
    const off = xfrm?.["a:off"] as Record<string, unknown> | undefined;
    const x = Number(off?.["@_x"] ?? 0) || 0;
    const y = Number(off?.["@_y"] ?? 0) || 0;

    const role: "title" | "subtitle" | "body" =
      phType === "title" || phType === "ctrTitle"
        ? "title"
        : phType === "subTitle"
        ? "subtitle"
        : "body";

    const paragraphs = parseParagraphsFromTxBody(sp["p:txBody"], role);
    if (paragraphs.length > 0) {
      params.out.push({
        x,
        y,
        order: params.counter.idx++,
        block: { type: "text", role, paragraphs },
      });
    }
  }

  for (const frameRaw of toArray(obj["p:graphicFrame"])) {
    if (!frameRaw || typeof frameRaw !== "object") continue;
    const frame = frameRaw as Record<string, unknown>;
    const xfrm = frame["p:xfrm"] as Record<string, unknown> | undefined;
    const off = xfrm?.["a:off"] as Record<string, unknown> | undefined;
    const x = Number(off?.["@_x"] ?? 0) || 0;
    const y = Number(off?.["@_y"] ?? 0) || 0;

    const graphic = frame["a:graphic"] as Record<string, unknown> | undefined;
    const gData = graphic?.["a:graphicData"] as Record<string, unknown> | undefined;
    const tbl = gData?.["a:tbl"] as Record<string, unknown> | undefined;
    if (!tbl) continue;

    const rows: string[][] = [];
    for (const trRaw of toArray(tbl["a:tr"])) {
      if (!trRaw || typeof trRaw !== "object") continue;
      const cells: string[] = [];
      for (const tcRaw of toArray((trRaw as Record<string, unknown>)["a:tc"])) {
        if (!tcRaw || typeof tcRaw !== "object") continue;
        cells.push(
          extractPlainTextFromTxBody((tcRaw as Record<string, unknown>)["a:txBody"])
        );
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) {
      params.out.push({
        x,
        y,
        order: params.counter.idx++,
        block: { type: "table", rows },
      });
    }
  }

  for (const picRaw of toArray(obj["p:pic"])) {
    if (!picRaw || typeof picRaw !== "object") continue;
    const pic = picRaw as Record<string, unknown>;
    const spPr = pic["p:spPr"] as Record<string, unknown> | undefined;
    const xfrm = spPr?.["a:xfrm"] as Record<string, unknown> | undefined;
    const off = xfrm?.["a:off"] as Record<string, unknown> | undefined;
    const x = Number(off?.["@_x"] ?? 0) || 0;
    const y = Number(off?.["@_y"] ?? 0) || 0;

    const blipFill = pic["p:blipFill"] as Record<string, unknown> | undefined;
    const blip = blipFill?.["a:blip"] as Record<string, unknown> | undefined;
    const embedId = String(blip?.["@_r:embed"] || "");
    if (!embedId) continue;

    const rel = params.slideRels.get(embedId);
    if (!rel) continue;
    const mediaPath = resolveZipTargetPath(params.slideBaseDir, rel.target);
    const mediaInfo = getMediaInfo(mediaPath);
    if (!mediaInfo) {
      params.imageBudget.skippedCount += 1;
      continue;
    }

    const mediaBuf = await params.readZipBuffer(mediaPath);
    if (!mediaBuf || mediaBuf.length === 0) continue;

    const nvPicPr = pic["p:nvPicPr"] as Record<string, unknown> | undefined;
    const cNvPr = nvPicPr?.["p:cNvPr"] as Record<string, unknown> | undefined;
    const alt = String(
      cNvPr?.["@_descr"] || cNvPr?.["@_name"] || "Hình minh họa slide"
    ).slice(0, 120);

    // Chỉ giữ inline base64 cho icon cực nhỏ <= 4 KB (tổng <= 32 KB/bài) để không làm phình Database
    if (
      mediaBuf.length <= MAX_INLINE_IMAGE_BYTES &&
      params.imageBudget.inlineUsedBytes + mediaBuf.length <=
        MAX_TOTAL_INLINE_IMAGES_BYTES
    ) {
      params.imageBudget.inlineUsedBytes += mediaBuf.length;
      params.out.push({
        x,
        y,
        order: params.counter.idx++,
        block: {
          type: "image",
          dataUrl: `data:${mediaInfo.mime};base64,${mediaBuf.toString("base64")}`,
          alt,
        },
      });
      continue;
    }

    // Mọi ảnh > 4 KB tách riêng ra lưu lên Google Drive (Learn on FBU/Ảnh/[Mã lớp]/), khử trùng SHA-256
    const sha256 = crypto.createHash("sha256").update(mediaBuf).digest("hex");
    const existing = params.imageBudget.externalBySha.get(sha256);
    if (existing) {
      params.out.push({
        x,
        y,
        order: params.counter.idx++,
        block: {
          type: "image",
          assetId: existing.placeholderId,
          alt,
        },
      });
      continue;
    }

    if (
      mediaBuf.length > MAX_EXTERNAL_SLIDE_IMAGE_BYTES ||
      params.imageBudget.extractedImages.length >=
        MAX_EXTERNAL_SLIDE_IMAGES_PER_DECK ||
      params.imageBudget.externalUsedBytes + mediaBuf.length >
        MAX_TOTAL_EXTERNAL_SLIDE_IMAGES_BYTES
    ) {
      params.imageBudget.skippedCount += 1;
      params.out.push({
        x,
        y,
        order: params.counter.idx++,
        block: {
          type: "notice",
          message:
            "Hình minh họa dung lượng rất lớn (> 2 MB) đã được lược bỏ để slide tải nhanh trên web.",
        },
      });
      continue;
    }

    const imageIndex = params.imageBudget.extractedImages.length + 1;
    const placeholderId = `__pending_slide_img_${imageIndex}__`;
    const extracted: ExtractedSlideImage = {
      placeholderId,
      sha256,
      buffer: mediaBuf,
      mimeType: mediaInfo.mime,
      ext: mediaInfo.ext,
      firstSlideNumber: params.slideNumber,
      imageIndex,
      alt,
    };
    params.imageBudget.externalBySha.set(sha256, extracted);
    params.imageBudget.extractedImages.push(extracted);
    params.imageBudget.externalUsedBytes += mediaBuf.length;

    params.out.push({
      x,
      y,
      order: params.counter.idx++,
      block: {
        type: "image",
        assetId: placeholderId,
        alt,
      },
    });
  }

  for (const grp of toArray(obj["p:grpSp"])) {
    await collectSlideVisualBlocks({
      ...params,
      node: grp,
    });
  }
}

/**
 * Thay thế các `placeholderId` ảnh slide bằng `assetId` thật sau khi đã tải ảnh lên Google Drive.
 * Nếu ảnh nào tải thất bại (không có trong `resolvedMap`), tự chuyển sang thông báo nhẹ thay vì vỡ ảnh.
 */
export function bindResolvedSlideImageAssets(
  deck: RenderedSlideDeck,
  resolvedMap: ReadonlyMap<string, string>
): RenderedSlideDeck {
  return {
    ...deck,
    slides: deck.slides.map((slide) => ({
      ...slide,
      blocks: slide.blocks.map((blk) => {
        if (blk.type !== "image" || !blk.assetId) return blk;
        if (!blk.assetId.startsWith("__pending_slide_img_")) return blk;
        const realAssetId = resolvedMap.get(blk.assetId);
        if (realAssetId) {
          return {
            type: "image" as const,
            assetId: realAssetId,
            alt: blk.alt,
          };
        }
        return {
          type: "notice" as const,
          message:
            "Hình minh họa slide tạm chưa hiển thị được (giảng viên vẫn tải được file gốc đầy đủ).",
        };
      }),
    })),
  };
}

export async function convertPptxBufferToDeck(
  buffer: Buffer
): Promise<
  | {
      ok: true;
      deck: RenderedSlideDeck;
      extractedImages: ExtractedSlideImage[];
    }
  | { ok: false; error: string }
> {
  if (!isZipMagicBytes(buffer)) {
    return {
      ok: false,
      error:
        "Nội dung tệp không phải file PowerPoint (.pptx) hợp lệ. Nếu là file .ppt cũ, vui lòng mở bằng PowerPoint và lưu lại thành .pptx.",
    };
  }

  const zipCheck = await validateZipBufferSafety(buffer);
  if (!zipCheck.ok) {
    return { ok: false, error: zipCheck.error };
  }

  const zip = zipCheck.zip;
  const presentationFile = zip.file("ppt/presentation.xml");
  if (!presentationFile) {
    return {
      ok: false,
      error:
        "Tệp .pptx không chứa cấu trúc PowerPoint chuẩn (thiếu ppt/presentation.xml). Vui lòng kiểm tra lại file.",
    };
  }

  let aspectRatio: "16:9" | "4:3" = "16:9";
  const orderedSlidePaths: string[] = [];

  try {
    const presXml = await presentationFile.async("string");
    const presDoc = xmlParser.parse(presXml) as Record<string, unknown>;
    const pres = presDoc["p:presentation"] as Record<string, unknown> | undefined;
    const sldSz = pres?.["p:sldSz"] as Record<string, unknown> | undefined;
    const cx = Number(sldSz?.["@_cx"] ?? 0);
    const cy = Number(sldSz?.["@_cy"] ?? 0);
    if (cx > 0 && cy > 0 && cx / cy < 1.55) {
      aspectRatio = "4:3";
    }

    const presRelsXml = await zip
      .file("ppt/_rels/presentation.xml.rels")
      ?.async("string");
    const presRels = parseRelsMap(presRelsXml);
    const sldIdLst = pres?.["p:sldIdLst"] as Record<string, unknown> | undefined;
    for (const item of toArray(sldIdLst?.["p:sldId"])) {
      if (!item || typeof item !== "object") continue;
      const rId = String((item as Record<string, unknown>)["@_r:id"] || "");
      const rel = presRels.get(rId);
      if (rel) {
        const slidePath = resolveZipTargetPath("ppt", rel.target);
        if (zip.file(slidePath)) {
          orderedSlidePaths.push(slidePath);
        }
      }
    }
  } catch {
    // Fallback below
  }

  if (orderedSlidePaths.length === 0) {
    const fallback: Array<{ num: number; path: string }> = [];
    zip.forEach((relPath) => {
      const m = relPath.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      if (m) fallback.push({ num: Number(m[1]), path: relPath });
    });
    fallback.sort((a, b) => a.num - b.num);
    for (const f of fallback) orderedSlidePaths.push(f.path);
  }

  if (orderedSlidePaths.length === 0) {
    return {
      ok: false,
      error: "File PowerPoint không chứa slide nào.",
    };
  }

  if (orderedSlidePaths.length > MAX_PPTX_SLIDES) {
    return {
      ok: false,
      error: `File PowerPoint có ${orderedSlidePaths.length} slide, vượt quá giới hạn tối đa ${MAX_PPTX_SLIDES} slide mỗi bài giảng.`,
    };
  }

  const imageBudget = {
    inlineUsedBytes: 0,
    externalUsedBytes: 0,
    skippedCount: 0,
    externalBySha: new Map<string, ExtractedSlideImage>(),
    extractedImages: [] as ExtractedSlideImage[],
  };
  const slides: RenderedSlide[] = [];

  for (let i = 0; i < orderedSlidePaths.length; i++) {
    const slidePath = orderedSlidePaths[i];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const rawXml = await slideFile.async("string");
    const normalizedXml = rawXml.replace(
      /<a:br(?:\s[^>]*)?(?:\/>|><\/a:br>)/gi,
      "<a:r><a:t>\n</a:t></a:r>"
    );
    const doc = xmlParser.parse(normalizedXml) as Record<string, unknown>;
    const sld = (doc["p:sld"] as Record<string, unknown> | undefined) ?? {};
    const cSld = sld["p:cSld"] as Record<string, unknown> | undefined;
    const spTree = cSld?.["p:spTree"];
    const backgroundHex = extractSlideBgHex(sld);

    const slideBaseDir = path.posix.dirname(slidePath);
    const slideFileName = path.posix.basename(slidePath);
    const relsPath = `${slideBaseDir}/_rels/${slideFileName}.rels`;
    const slideRels = parseRelsMap(await zip.file(relsPath)?.async("string"));

    const positioned: PositionedBlock[] = [];
    await collectSlideVisualBlocks({
      node: spTree,
      slideNumber: i + 1,
      out: positioned,
      counter: { idx: 0 },
      slideRels,
      slideBaseDir,
      readZipBuffer: async (zipPath) => {
        const zf = zip.file(zipPath);
        if (!zf) return null;
        return Buffer.from(await zf.async("uint8array"));
      },
      imageBudget,
    });

    positioned.sort((a, b) => {
      const yDiff = Math.abs(a.y - b.y);
      if (yDiff > 150000) return a.y - b.y;
      if (a.x !== b.x) return a.x - b.x;
      return a.order - b.order;
    });

    const blocks = normalizeSlideBlocksForDisplay(
      positioned.map((p) => p.block)
    );
    let title = "";
    for (const blk of blocks) {
      if (blk.type === "text" && blk.role === "title") {
        title = blk.paragraphs
          .map((p) => p.runs.map((r) => r.text).join(""))
          .join(" ")
          .trim();
        if (title) break;
      }
    }
    if (!title) {
      const firstText = blocks.find((b) => b.type === "text");
      if (firstText && firstText.type === "text") {
        title =
          firstText.paragraphs[0]?.runs
            .map((r) => r.text)
            .join("")
            .trim()
            .slice(0, 90) || "";
      }
    }
    if (!title) {
      title = `Slide ${i + 1}`;
    }

    let notes: string | null = null;
    for (const rel of slideRels.values()) {
      if (rel.type.endsWith("/notesSlide")) {
        const notesPath = resolveZipTargetPath(slideBaseDir, rel.target);
        const notesXml = await zip.file(notesPath)?.async("string");
        if (notesXml) {
          const notesDoc = xmlParser.parse(notesXml) as Record<string, unknown>;
          const notesRoot = notesDoc["p:notes"] as
            | Record<string, unknown>
            | undefined;
          const notesCsld = notesRoot?.["p:cSld"] as
            | Record<string, unknown>
            | undefined;
          const notesSpTree = notesCsld?.["p:spTree"] as
            | Record<string, unknown>
            | undefined;
          const noteParts: string[] = [];
          for (const nSp of toArray(notesSpTree?.["p:sp"])) {
            if (!nSp || typeof nSp !== "object") continue;
            const nObj = nSp as Record<string, unknown>;
            const nvSpPr = nObj["p:nvSpPr"] as
              | Record<string, unknown>
              | undefined;
            const nvPr = nvSpPr?.["p:nvPr"] as
              | Record<string, unknown>
              | undefined;
            const ph = nvPr?.["p:ph"] as Record<string, unknown> | undefined;
            if (ph?.["@_type"] === "sldNum") continue;
            const txt = extractPlainTextFromTxBody(nObj["p:txBody"]);
            if (txt) noteParts.push(txt);
          }
          if (noteParts.length > 0) {
            notes = noteParts.join("\n").trim();
          }
        }
        break;
      }
    }

    slides.push({
      index: i,
      number: i + 1,
      title,
      backgroundHex,
      blocks,
      notes,
    });
  }

  const warnings: string[] = [];
  if (imageBudget.skippedCount > 0) {
    warnings.push(
      `Có ${imageBudget.skippedCount} hình ảnh quá lớn (> 2 MB) hoặc định dạng vector chưa hiển thị trực tiếp (đã giữ nhẹ bản xem trên web).`
    );
  }

  return {
    ok: true,
    deck: {
      version: 1,
      kind: "PPTX_LECTURE",
      aspectRatio,
      slideCount: slides.length,
      slides,
      warnings,
    },
    extractedImages: imageBudget.extractedImages,
  };
}
