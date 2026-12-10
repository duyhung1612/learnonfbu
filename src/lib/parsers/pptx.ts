import { XMLParser } from "fast-xml-parser";
import { validateZipBufferSafety } from "./zip-safety";
import {
  ACCEPTABLE_ANSWERS_LINE_RE,
  ANSWER_LINE_RE,
  detectSectionDirective,
  EXPLANATION_LINE_RE,
  normalizeCorrectOption,
  parseQuestionTextLines,
} from "./common";
import {
  EssaySubtypeKind,
  MAX_QUESTIONS_PER_FILE,
  ParsedQuestion,
  ParseResult,
  QuestionKind,
  validateParsedQuestion,
} from "./types";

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

function collectTextFromRun(node: unknown): string {
  if (node === null || node === undefined) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node !== "object") return "";

  const obj = node as Record<string, unknown>;
  if ("#text" in obj) {
    return String(obj["#text"] ?? "");
  }
  return "";
}

function extractParagraphLines(pNode: unknown): string[] {
  if (!pNode || typeof pNode !== "object") return [];
  const p = pNode as Record<string, unknown>;
  const parts: string[] = [];

  for (const r of toArray(p["a:r"])) {
    if (r && typeof r === "object") {
      const t = (r as Record<string, unknown>)["a:t"];
      parts.push(collectTextFromRun(t));
    }
  }
  for (const fld of toArray(p["a:fld"])) {
    if (fld && typeof fld === "object") {
      const t = (fld as Record<string, unknown>)["a:t"];
      parts.push(collectTextFromRun(t));
    }
  }

  return parts
    .join("")
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

function extractTxBodyLines(txBody: unknown): string[] {
  if (!txBody || typeof txBody !== "object") return [];
  const body = txBody as Record<string, unknown>;
  const lines: string[] = [];
  for (const p of toArray(body["a:p"])) {
    lines.push(...extractParagraphLines(p));
  }
  return lines;
}

interface PositionedBlock {
  x: number;
  y: number;
  order: number;
  lines: string[];
}

function collectSlideBlocks(
  node: unknown,
  blocks: PositionedBlock[],
  counter: { idx: number },
  skipSlideNumPlaceholder = false
) {
  if (!node || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;

  for (const sp of toArray(obj["p:sp"])) {
    if (!sp || typeof sp !== "object") continue;
    const spObj = sp as Record<string, unknown>;

    if (skipSlideNumPlaceholder) {
      const nvSpPr = spObj["p:nvSpPr"] as Record<string, unknown> | undefined;
      const nvPr = nvSpPr?.["p:nvPr"] as Record<string, unknown> | undefined;
      const ph = nvPr?.["p:ph"] as Record<string, unknown> | undefined;
      if (ph?.["@_type"] === "sldNum") continue;
    }

    const spPr = spObj["p:spPr"] as Record<string, unknown> | undefined;
    const xfrm = spPr?.["a:xfrm"] as Record<string, unknown> | undefined;
    const off = xfrm?.["a:off"] as Record<string, unknown> | undefined;
    const x = Number(off?.["@_x"] ?? 0) || 0;
    const y = Number(off?.["@_y"] ?? 0) || 0;

    const lines = extractTxBodyLines(spObj["p:txBody"]);
    if (lines.length > 0) {
      blocks.push({ x, y, order: counter.idx++, lines });
    }
  }

  for (const grp of toArray(obj["p:grpSp"])) {
    collectSlideBlocks(grp, blocks, counter, skipSlideNumPlaceholder);
  }

  for (const frame of toArray(obj["p:graphicFrame"])) {
    if (!frame || typeof frame !== "object") continue;
    const fObj = frame as Record<string, unknown>;
    const xfrm = fObj["p:xfrm"] as Record<string, unknown> | undefined;
    const off = xfrm?.["a:off"] as Record<string, unknown> | undefined;
    const x = Number(off?.["@_x"] ?? 0) || 0;
    const y = Number(off?.["@_y"] ?? 0) || 0;

    const graphic = fObj["a:graphic"] as Record<string, unknown> | undefined;
    const gData = graphic?.["a:graphicData"] as Record<string, unknown> | undefined;
    const tbl = gData?.["a:tbl"] as Record<string, unknown> | undefined;
    if (tbl) {
      const tblLines: string[] = [];
      for (const tr of toArray(tbl["a:tr"])) {
        if (!tr || typeof tr !== "object") continue;
        const rowParts: string[] = [];
        for (const tc of toArray((tr as Record<string, unknown>)["a:tc"])) {
          if (!tc || typeof tc !== "object") continue;
          const cellLines = extractTxBodyLines(
            (tc as Record<string, unknown>)["a:txBody"]
          );
          if (cellLines.length > 0) rowParts.push(cellLines.join(" "));
        }
        if (rowParts.length > 0) tblLines.push(rowParts.join("   "));
      }
      if (tblLines.length > 0) {
        blocks.push({ x, y, order: counter.idx++, lines: tblLines });
      }
    }
  }
}

function extractLinesFromSlideXml(
  xmlString: string,
  skipSlideNumPlaceholder = false
): string[] {
  // Chuyển thẻ ngắt dòng <a:br/> thành ký tự xuống dòng thực trong <a:t>
  const normalizedXml = xmlString.replace(
    /<a:br(?:\s[^>]*)?(?:\/>|><\/a:br>)/gi,
    "<a:r><a:t>\n</a:t></a:r>"
  );
  const doc = xmlParser.parse(normalizedXml) as Record<string, unknown>;
  const root =
    (doc["p:sld"] as Record<string, unknown> | undefined) ||
    (doc["p:notes"] as Record<string, unknown> | undefined);
  const cSld = root?.["p:cSld"] as Record<string, unknown> | undefined;
  const spTree = cSld?.["p:spTree"];
  if (!spTree) return [];

  const blocks: PositionedBlock[] = [];
  collectSlideBlocks(spTree, blocks, { idx: 0 }, skipSlideNumPlaceholder);

  // Sắp xếp TextBox theo chiều dọc từ trên xuống dưới (nhóm gần Y), rồi từ trái sang phải
  blocks.sort((a, b) => {
    const yDiff = Math.abs(a.y - b.y);
    if (yDiff > 150000) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return a.order - b.order;
  });

  return blocks.flatMap((b) => b.lines);
}

function resolveNotesPath(relsXml: string): string | null {
  const parsed = xmlParser.parse(relsXml) as Record<string, unknown>;
  const rels = parsed["Relationships"] as Record<string, unknown> | undefined;
  for (const rel of toArray(rels?.["Relationship"])) {
    if (!rel || typeof rel !== "object") continue;
    const r = rel as Record<string, unknown>;
    const type = String(r["@_Type"] || "");
    if (type.endsWith("/notesSlide")) {
      const target = String(r["@_Target"] || "");
      if (!target) continue;
      // Target thường là "../notesSlides/notesSlide1.xml"
      const normalized = target.replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
      return normalized.startsWith("ppt/") ? normalized : `ppt/${normalized}`;
    }
  }
  return null;
}

export async function parsePptxBuffer(buffer: Buffer): Promise<ParseResult> {
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    return {
      success: false,
      fileType: "pptx",
      questions: [],
      warnings: [],
      fatalError:
        'File không đúng chuẩn PowerPoint (.pptx). Nếu là file .ppt cũ, vui lòng mở bằng PowerPoint và chọn "Save As" sang .pptx.',
    };
  }

  try {
    const zipCheck = await validateZipBufferSafety(buffer);
    if (!zipCheck.ok) {
      return {
        success: false,
        fileType: "pptx",
        questions: [],
        warnings: [],
        fatalError: zipCheck.error,
      };
    }
    const zip = zipCheck.zip;
    const slideEntries: Array<{ num: number; path: string }> = [];

    zip.forEach((relativePath) => {
      const m = relativePath.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      if (m) {
        slideEntries.push({ num: Number(m[1]), path: relativePath });
      }
    });

    slideEntries.sort((a, b) => a.num - b.num);

    if (slideEntries.length === 0) {
      return {
        success: false,
        fileType: "pptx",
        questions: [],
        warnings: [],
        fatalError: "File PowerPoint không chứa slide nào.",
      };
    }

    if (slideEntries.length > MAX_QUESTIONS_PER_FILE) {
      return {
        success: false,
        fileType: "pptx",
        questions: [],
        warnings: [],
        fatalError: `File PowerPoint có ${slideEntries.length} slide, vượt quá giới hạn tối đa ${MAX_QUESTIONS_PER_FILE} câu mỗi lần upload.`,
      };
    }

    const questions: ParsedQuestion[] = [];
    const warnings: string[] = [];
    let activeType: QuestionKind = "MULTIPLE_CHOICE";
    let activeEssaySubtype: EssaySubtypeKind | undefined;

    for (let i = 0; i < slideEntries.length; i++) {
      const entry = slideEntries[i];
      const slideLabel = `Slide ${entry.num}`;
      const slideXml = await zip.file(entry.path)?.async("string");
      const slideLines = slideXml ? extractLinesFromSlideXml(slideXml) : [];

      let notesLines: string[] = [];
      const relsFile = zip.file(`ppt/slides/_rels/slide${entry.num}.xml.rels`);
      if (relsFile) {
        const relsXml = await relsFile.async("string");
        const notesPath = resolveNotesPath(relsXml);
        if (notesPath) {
          const notesXml = await zip.file(notesPath)?.async("string");
          if (notesXml) {
            notesLines = extractLinesFromSlideXml(notesXml, true);
          }
        }
      }

      if (slideLines.length === 0 && notesLines.length === 0) {
        questions.push(
          validateParsedQuestion({
            index: questions.length + 1,
            sourceLabel: slideLabel,
            questionType: activeType,
            content: "",
            choices: [],
            correctOption: null,
            explanation: "",
          })
        );
        continue;
      }

      // Nếu slide chỉ là trang phân chia phần (vd: "PART 4. MATCHING") thì cập nhật trạng thái phần rồi bỏ qua slide tiêu đề
      const primaryLines = slideLines.length > 0 ? slideLines : notesLines;
      const isPureBannerSlide =
        primaryLines.length > 0 &&
        primaryLines.every((l) => Boolean(detectSectionDirective(l)));
      if (isPureBannerSlide && (slideLines.length === 0 || notesLines.length === 0)) {
        for (const l of primaryLines) {
          const dir = detectSectionDirective(l);
          if (dir?.questionType) activeType = dir.questionType;
          if (dir?.essaySubtype) activeEssaySubtype = dir.essaySubtype;
          else if (dir?.questionType && dir.questionType !== "ESSAY") {
            activeEssaySubtype = undefined;
          }
        }
        continue;
      }

      const slideParsed = parseQuestionTextLines(primaryLines, {
        allowImplicitSingleQuestion: true,
        sourceLabelOverride: slideLabel,
        defaultQuestionType: activeType,
        defaultEssaySubtype: activeEssaySubtype,
      });

      activeType = slideParsed.lastQuestionType;
      activeEssaySubtype = slideParsed.lastEssaySubtype;

      // Nếu một slide chứa nhiều câu hỏi (hoặc nhiều phần)
      if (slideParsed.questions.length > 1) {
        for (const sq of slideParsed.questions) {
          questions.push({
            ...sq,
            index: questions.length + 1,
          });
        }
        continue;
      }

      let baseQ = slideParsed.questions[0];
      if (!baseQ) {
        continue;
      }

      // Hỗ trợ Matching hoặc Tự luận đặt đáp án trong Speaker Notes khi trên slide chưa có
      if (
        slideLines.length > 0 &&
        notesLines.length > 0 &&
        (baseQ.questionType === "MATCHING" || baseQ.questionType === "ESSAY")
      ) {
        const combinedParsed = parseQuestionTextLines([...slideLines, ...notesLines], {
          allowImplicitSingleQuestion: true,
          sourceLabelOverride: slideLabel,
          defaultQuestionType: baseQ.questionType,
          defaultEssaySubtype: baseQ.essaySubtype || undefined,
        });
        if (combinedParsed.questions[0]) {
          baseQ = {
            ...combinedParsed.questions[0],
            index: questions.length + 1,
          };
          questions.push(baseQ);
          continue;
        }
      }

      let correctOption = baseQ.correctOption;
      let explanation = baseQ.explanation;
      let essaySampleAnswer = baseQ.essaySampleAnswer;
      let essayAcceptableAnswers = baseQ.essayAcceptableAnswers;
      const extraErrors: string[] = [];

      if (slideLines.length > 0 && notesLines.length > 0) {
        let readingExp = false;
        const notesExpLines: string[] = [];

        for (const nLine of notesLines) {
          if (baseQ.questionType === "ESSAY") {
            const accM = nLine.match(ACCEPTABLE_ANSWERS_LINE_RE);
            if (accM) {
              readingExp = false;
              if (!essayAcceptableAnswers?.length && accM[1]?.trim()) {
                essayAcceptableAnswers = accM[1]
                  .split(/\s*[|;]\s*/)
                  .map((x) => x.trim())
                  .filter(Boolean);
              }
              continue;
            }
          }

          const ansM = nLine.match(ANSWER_LINE_RE);
          if (ansM) {
            readingExp = false;
            if (baseQ.questionType === "ESSAY") {
              if (!essaySampleAnswer && ansM[1]?.trim()) {
                essaySampleAnswer = ansM[1].trim();
              }
            } else if (!correctOption) {
              const parsedAns = normalizeCorrectOption(ansM[1] || "");
              if (parsedAns.label) {
                correctOption = parsedAns.label;
              } else if (parsedAns.error) {
                extraErrors.push(`${slideLabel} (Notes): ${parsedAns.error}`);
              }
            }
            continue;
          }

          const expM = nLine.match(EXPLANATION_LINE_RE);
          if (expM) {
            readingExp = true;
            if (expM[1]?.trim()) notesExpLines.push(expM[1].trim());
            continue;
          }

          if (readingExp) {
            notesExpLines.push(nLine);
          }
        }

        if (!explanation && notesExpLines.length > 0) {
          explanation = notesExpLines.join("\n").trim();
        }
      }

      const validated = validateParsedQuestion({
        index: questions.length + 1,
        sourceLabel: slideLabel,
        questionType: baseQ.questionType,
        essaySubtype: baseQ.essaySubtype,
        essayPromptHint: baseQ.essayPromptHint,
        essaySampleAnswer,
        essayAcceptableAnswers,
        matchingPairs: baseQ.matchingPairs,
        content: baseQ.content,
        choices: baseQ.choices,
        correctOption,
        explanation,
      });

      if (extraErrors.length > 0) {
        validated.errors = [...extraErrors, ...validated.errors];
      } else if (baseQ.questionType === "MATCHING" && baseQ.errors.length > 0) {
        validated.errors = baseQ.errors;
      }
      questions.push(validated);
    }

    return {
      success: true,
      fileType: "pptx",
      questions,
      warnings,
    };
  } catch (err) {
    return {
      success: false,
      fileType: "pptx",
      questions: [],
      warnings: [],
      fatalError:
        err instanceof Error
          ? `Không thể đọc file PowerPoint (.pptx): ${err.message}`
          : "Không thể đọc file PowerPoint (.pptx). Vui lòng kiểm tra lại file.",
    };
  }
}
