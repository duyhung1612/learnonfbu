import mammoth from "mammoth";
import { extractText } from "unpdf";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import ExcelJS from "exceljs";
import { parseCsvRows } from "./xlsx";
import {
  detectSectionDirective,
  parseQuestionTextLines,
} from "./common";
import {
  AiImportReport,
  CHOICE_LABELS,
  ChoiceLabel,
  EssaySubtypeKind,
  MAX_QUESTIONS_PER_FILE,
  ParsedChoice,
  ParsedQuestion,
  ParseResult,
  QuestionKind,
  validateParsedQuestion,
} from "./types";

const AI_CHOICE_HINT_TOKEN = "[[__AI_BOLD_MARK__]]";

const NON_AI_FATAL_PATTERNS = [
  /bản scan/i,
  /ảnh chụp/i,
  /không đúng chuẩn/i,
  /bị rỗng/i,
  /vượt quá giới hạn/i,
  /định dạng \.doc cũ/i,
  /định dạng \.ppt cũ/i,
  /không được hỗ trợ/i,
  /mật khẩu/i,
];

export function isUnrecoverableFatalError(fatalError?: string): boolean {
  if (!fatalError) return false;
  return NON_AI_FATAL_PATTERNS.some((re) => re.test(fatalError));
}

function decodeHtml(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

/**
 * Trích xuất văn bản thô từ các định dạng Word / PDF / PowerPoint / Excel / CSV
 * để AI Normalizer phân tích và sửa định dạng bị lệch chuẩn.
 */
async function extractRawTextLines(params: {
  ext: "docx" | "pdf" | "pptx" | "xlsx" | "csv";
  buffer: Buffer;
}): Promise<string[]> {
  if (params.ext === "docx") {
    const htmlRes = await mammoth.convertToHtml({ buffer: params.buffer });
    const html = htmlRes.value || "";
    // Đánh dấu nhẹ các đáp án được giáo viên in đậm/gạch chân (chỉ dùng làm gợi ý, không tự ý bịa nếu mơ hồ)
    const annotated = html
      .replace(
        /<(?:strong|b|u)\b[^>]*>\s*([A-D]\s*[.)][^<]{0,120})\s*<\/(?:strong|b|u)>/gi,
        (_, inner) => ` ${inner} ${AI_CHOICE_HINT_TOKEN} `
      )
      .replace(/<\/(p|li|tr|h[1-6]|div)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/t[dh]>/gi, "   ")
      .replace(/<[^>]+>/g, " ");
    const htmlLines = decodeHtml(annotated)
      .split(/\r?\n/)
      .map((l) => l.replace(/[ \t]+/g, " ").trim())
      .filter(Boolean);

    if (htmlLines.length > 0) return htmlLines;

    const rawRes = await mammoth.extractRawText({ buffer: params.buffer });
    return rawRes.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }

  if (params.ext === "pdf") {
    const { text } = await extractText(new Uint8Array(params.buffer), {
      mergePages: false,
    });
    const pages = Array.isArray(text) ? text : [String(text || "")];
    return pages
      .flatMap((p) => p.split(/\r?\n/))
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          !/^(?:(?:trang|page)\s*)?\d+(?:\s*\/\s*\d+)?$|^-\s*\d+\s*-$/i.test(l)
      );
  }

  if (params.ext === "pptx") {
    const zip = await JSZip.loadAsync(params.buffer);
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      trimValues: false,
      parseTagValue: false,
    });
    const slideNames = Object.keys(zip.files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)/i)?.[1] || 0);
        return na - nb;
      });

    const lines: string[] = [];
    const collectText = (node: unknown, out: string[]) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const item of node) collectText(item, out);
        return;
      }
      const obj = node as Record<string, unknown>;
      if ("a:t" in obj) {
        const val = obj["a:t"];
        if (typeof val === "string" || typeof val === "number") {
          out.push(String(val));
        } else if (val && typeof val === "object" && "#text" in (val as Record<string, unknown>)) {
          out.push(String((val as Record<string, unknown>)["#text"] || ""));
        }
      }
      if ("a:p" in obj) {
        const pList = Array.isArray(obj["a:p"]) ? obj["a:p"] : [obj["a:p"]];
        for (const p of pList) {
          const buf: string[] = [];
          collectText(p, buf);
          const merged = buf.join("").replace(/[ \t]+/g, " ").trim();
          if (merged) out.push(merged);
        }
        return;
      }
      for (const key of Object.keys(obj)) {
        if (key !== "@_idx" && key !== "a:t") {
          collectText(obj[key], out);
        }
      }
    };

    for (const sName of slideNames) {
      const sIdx = Number(sName.match(/slide(\d+)/i)?.[1] || 0);
      const xml = await zip.files[sName].async("string");
      const parsed = parser.parse(xml);
      const sLines: string[] = [];
      collectText(parsed, sLines);
      if (sLines.length > 0) {
        lines.push(...sLines);
      }

      const notePath = `ppt/notesSlides/notesSlide${sIdx}.xml`;
      if (zip.files[notePath]) {
        const nXml = await zip.files[notePath].async("string");
        const nParsed = parser.parse(nXml);
        const nLines: string[] = [];
        collectText(nParsed, nLines);
        lines.push(...nLines.filter((l) => l !== String(sIdx)));
      }
    }
    return lines;
  }

  // Excel / CSV
  const rows: string[][] = [];
  if (params.ext === "csv") {
    rows.push(...parseCsvRows(params.buffer.toString("utf8")));
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(params.buffer as unknown as ArrayBuffer);
    for (const ws of wb.worksheets) {
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals: string[] = [];
        const maxCol = Math.max(row.cellCount, 10);
        for (let c = 1; c <= maxCol; c++) {
          const cellVal = row.getCell(c).value;
          const str =
            cellVal === null || cellVal === undefined
              ? ""
              : typeof cellVal === "object" && "text" in cellVal && typeof cellVal.text === "string"
              ? cellVal.text
              : typeof cellVal === "object" && "richText" in cellVal && Array.isArray(cellVal.richText)
              ? cellVal.richText.map((r) => r.text || "").join("")
              : typeof cellVal === "object" && "result" in cellVal && cellVal.result !== undefined
              ? String(cellVal.result)
              : String(cellVal);
          vals.push(str.trim());
        }
        if (vals.some(Boolean)) rows.push(vals);
      });
    }
  }

  // Chuyển dòng Excel/CSV tự do thành dòng văn bản có cấu trúc để phân tích thông minh
  return convertSpreadsheetRowsToTextLines(rows);
}

function normColHeader(raw: string): string {
  return raw
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function convertSpreadsheetRowsToTextLines(rows: string[][]): string[] {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return [];

  // Kiểm tra xem dòng đầu có giống tiêu đề cột linh hoạt hay không
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(4, nonEmpty.length); i++) {
    const joined = nonEmpty[i].map(normColHeader).join(" ");
    if (
      /(question|cauhoi|noidung|prompt|stem|term)/.test(joined) &&
      /(answer|dapan|right|key|optiona|luachona|^a$)/.test(joined)
    ) {
      headerRowIdx = i;
      break;
    }
  }

  const lines: string[] = [];

  if (headerRowIdx >= 0) {
    const header = nonEmpty[headerRowIdx].map(normColHeader);
    const findIdx = (patterns: RegExp[]) =>
      header.findIndex((h) => patterns.some((p) => p.test(h)));

    const iType = findIdx([/loai/, /phan/, /type/, /section/, /category/]);
    const iStem = findIdx([/cauhoi/, /noidung/, /question/, /prompt/, /stem/]);
    const iA = findIdx([/luachona/, /optiona/, /choicea/, /^a$/, /^opt1$/, /dapan1/]);
    const iB = findIdx([/luachonb/, /optionb/, /choiceb/, /^b$/, /^opt2$/, /dapan2/]);
    const iC = findIdx([/luachonc/, /optionc/, /choicec/, /^c$/, /^opt3$/, /dapan3/]);
    const iD = findIdx([/luachond/, /optiond/, /choiced/, /^d$/, /^opt4$/, /dapan4/]);
    const iAns = findIdx([/dapandung/, /correct/, /answerkey/, /^answer$/, /^dapan$/, /^key$/, /^right$/]);
    const iExp = findIdx([/giaithich/, /explain/, /explanation/, /note/]);

    let qCounter = 1;
    for (let r = headerRowIdx + 1; r < nonEmpty.length; r++) {
      const cells = nonEmpty[r];
      const stem = iStem >= 0 ? cells[iStem]?.trim() : cells[0]?.trim();
      if (!stem) continue;

      const rawType = iType >= 0 ? cells[iType]?.trim() : "";
      if (rawType) {
        const dir = detectSectionDirective(rawType);
        if (dir?.questionType) {
          lines.push(rawType);
        }
      }

      const prefixedStem = /^(?:câu|question)\s*\d+/i.test(stem)
        ? stem
        : `Câu ${qCounter++}: ${stem}`;
      lines.push(prefixedStem);

      if (iA >= 0 && cells[iA]?.trim()) lines.push(`A. ${cells[iA].trim()}`);
      if (iB >= 0 && cells[iB]?.trim()) lines.push(`B. ${cells[iB].trim()}`);
      if (iC >= 0 && cells[iC]?.trim()) lines.push(`C. ${cells[iC].trim()}`);
      if (iD >= 0 && cells[iD]?.trim()) lines.push(`D. ${cells[iD].trim()}`);
      if (iAns >= 0 && cells[iAns]?.trim()) lines.push(`Đáp án: ${cells[iAns].trim()}`);
      if (iExp >= 0 && cells[iExp]?.trim()) lines.push(`Giải thích: ${cells[iExp].trim()}`);
    }
    if (lines.length > 0) return lines;
  }

  // Fallback: file Excel trình bày dạng từng dòng tự do
  for (const row of nonEmpty) {
    const filled = row.map((c) => c.trim()).filter(Boolean);
    if (filled.length === 1) {
      lines.push(filled[0]);
    } else if (filled.length >= 2) {
      lines.push(filled.join("   "));
    }
  }
  return lines;
}

interface ExtractedAnswerKeys {
  mcKeys: Map<number, ChoiceLabel>;
  essayKeys: Map<number, string>;
  bodyLines: string[];
  hadAnswerKeySection: boolean;
}

function extractAnswerKeySection(rawLines: string[]): ExtractedAnswerKeys {
  const mcKeys = new Map<number, ChoiceLabel>();
  const essayKeys = new Map<number, string>();

  // Tìm vị trí tiêu đề bảng đáp án ở phần sau tài liệu (hoặc cuối file)
  let splitIdx = -1;
  for (let i = Math.floor(rawLines.length * 0.35); i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (
      /^(?:bảng\s*)?(?:đáp\s*án|dap\s*an|answer\s*key|keys?|hướng\s*dẫn\s*chấm)\s*(?:tham\s*khảo|chi\s*tiết)?\s*[:.\-–]?\s*$/i.test(
        line
      ) ||
      /^(?:đáp\s*án|answer\s*key|key)\s*[:.\-–]\s*(?:\d+\s*[.\-:\s]*[A-D]\b)/i.test(line)
    ) {
      splitIdx = i;
      break;
    }
  }

  if (splitIdx === -1) {
    return { mcKeys, essayKeys, bodyLines: rawLines, hadAnswerKeySection: false };
  }

  const keyLines = rawLines.slice(splitIdx);
  for (const line of keyLines) {
    const clean = line
      .replace(/^(?:đáp\s*án|dap\s*an|answer\s*key|keys?)\s*[:.\-–]\s*/i, "")
      .trim();
    if (!clean) continue;

    // Bắt nhiều cặp "1.A  2-B  3: C  4 D" trên cùng dòng
    const pairMatches = Array.from(
      clean.matchAll(/(?:^|[\s,;|])(\d{1,3})\s*(?:[.)\-:=–]|\s+)\s*([A-D])(?=$|[\s,;|.])/gi)
    );
    if (pairMatches.length > 0) {
      for (const m of pairMatches) {
        const qNum = Number(m[1]);
        const letter = m[2].toUpperCase() as ChoiceLabel;
        if (qNum > 0 && CHOICE_LABELS.includes(letter)) {
          mcKeys.set(qNum, letter);
        }
      }
      continue;
    }

    // Bắt dòng đáp án tự luận dạng "5. The project was completed on time."
    const essayM = clean.match(/^(\d{1,3})\s*[.):\-–]\s+(.{3,})$/);
    if (essayM && !/^[A-D]\s*[.)]/i.test(essayM[2])) {
      const qNum = Number(essayM[1]);
      if (qNum > 0) {
        essayKeys.set(qNum, essayM[2].trim());
      }
    }
  }

  return {
    mcKeys,
    essayKeys,
    bodyLines: rawLines.slice(0, splitIdx),
    hadAnswerKeySection: mcKeys.size > 0 || essayKeys.size > 0,
  };
}

function splitInlineChoicesIfNeeded(line: string): { lines: string[]; splitApplied: boolean } {
  const clean = line.trim();
  // Tách 2-4 phương án nằm trên cùng một dòng: "A. foo   B. bar   C. baz   D. qux" hoặc "(a) ... (b) ..."
  const normalizedTokenLine = clean
    .replace(/\(([A-Da-d])\)\s+/g, (_, l) => ` ${l.toUpperCase()}. `)
    .replace(/(?:^|\s)([a-d])\s*\)\s+/g, (_, l) => ` ${l.toUpperCase()}. `);

  const markerRe = /(?:^|\s)([A-D])\s*[.)]\s+/g;
  const matches = Array.from(normalizedTokenLine.matchAll(markerRe));
  if (matches.length >= 2) {
    // Kiểm tra thứ tự A -> B -> C -> D hợp lệ (tránh cắt nhầm từ viết tắt trong câu)
    const letters = matches.map((m) => m[1].toUpperCase());
    if (letters[0] === "A" && letters[1] === "B") {
      const result: string[] = [];
      const prefix = normalizedTokenLine.slice(0, matches[0].index!).trim();
      if (prefix) result.push(prefix);
      for (let i = 0; i < matches.length; i++) {
        const start = matches[i].index!;
        const end =
          i + 1 < matches.length ? matches[i + 1].index! : normalizedTokenLine.length;
        const part = normalizedTokenLine.slice(start, end).trim();
        if (part) result.push(part);
      }
      return { lines: result, splitApplied: true };
    }
  }
  return { lines: [clean], splitApplied: false };
}

interface NormalizedLineBundle {
  normalizedLines: string[];
  questionChangesByOrder: Map<number, string[]>;
  ambiguousBoldQuestions: Set<number>;
  matchingAnswerLines: string[];
}

function preprocessMessyLines(bodyLines: string[]): NormalizedLineBundle {
  const normalizedLines: string[] = [];
  const questionChangesByOrder = new Map<number, string[]>();
  const ambiguousBoldQuestions = new Set<number>();

  let currentSection: QuestionKind | null = null;
  let currentQNum = 0;
  let boldCandidatesForCurrentQ: ChoiceLabel[] = [];
  const changesForCurrentQ = new Set<string>();

  const flushCurrentQHint = () => {
    if (currentQNum > 0) {
      if (boldCandidatesForCurrentQ.length === 1) {
        normalizedLines.push(`Đáp án: ${boldCandidatesForCurrentQ[0]}`);
        changesForCurrentQ.add(
          `Nhận diện đáp án ${boldCandidatesForCurrentQ[0]} được đánh dấu (*) / in đậm trong đề`
        );
      } else if (boldCandidatesForCurrentQ.length > 1) {
        ambiguousBoldQuestions.add(currentQNum);
      }
      if (changesForCurrentQ.size > 0) {
        questionChangesByOrder.set(currentQNum, Array.from(changesForCurrentQ));
      }
    }
    boldCandidatesForCurrentQ = [];
    changesForCurrentQ.clear();
  };

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i].trim();
    if (!line) continue;

    // 1. Tiêu đề phần tiếng Việt/Anh linh hoạt -> chuẩn
    const looseSection = detectSectionDirective(line);
    if (looseSection?.questionType) {
      flushCurrentQHint();
      currentSection = looseSection.questionType;
      normalizedLines.push(line);
      continue;
    }

    // Tự động nhận diện tiêu đề phần tự do mà detectSectionDirective chưa bắt ("I. Multiple choice", "B. Writing", "Listening comprehension", "Nối từ")
    if (
      line.length <= 75 &&
      !/[?]$/.test(line) &&
      !/^([A-D]\s*[.)]|câu\s*\d+)/i.test(line)
    ) {
      if (/^(?:[IVX\d]+\s*[.)\-:]\s*)?(?:trắc\s*nghiệm|multiple\s*choice|grammar\s*&?\s*vocabulary|vocabulary\s*&?\s*grammar)\b/i.test(line)) {
        flushCurrentQHint();
        currentSection = "MULTIPLE_CHOICE";
        normalizedLines.push("PHẦN 1. TRẮC NGHIỆM");
        continue;
      }
      if (/^(?:[IVX\d]+\s*[.)\-:]\s*)?(?:tự\s*luận|writing|translation|dịch|sentence\s*rewrite|viết\s*lại\s*câu)\b/i.test(line)) {
        flushCurrentQHint();
        currentSection = "ESSAY";
        normalizedLines.push("PHẦN 2. TỰ LUẬN");
        continue;
      }
      if (/^(?:[IVX\d]+\s*[.)\-:]\s*)?(?:listening|nghe|audio\s*part)\b/i.test(line)) {
        flushCurrentQHint();
        currentSection = "LISTENING";
        normalizedLines.push("PHẦN 3. LISTENING");
        continue;
      }
      if (/^(?:[IVX\d]+\s*[.)\-:]\s*)?(?:matching|nối\s*từ|ghép\s*cột|match\s+each)\b/i.test(line)) {
        flushCurrentQHint();
        currentSection = "MATCHING";
        normalizedLines.push("PART 5. MATCHING");
        continue;
      }
    }

    // 2. Nếu đang ở phần Matching, giữ nguyên cấu trúc cặp nối
    if (currentSection === "MATCHING") {
      normalizedLines.push(line);
      continue;
    }

    // 3. Phát hiện đánh số câu kiểu "1)", "(1)", "Q1.", "Question 1.", "Bài 1.", hoặc "1. ..." khi phía sau có phương án A./B.
    const nextLookahead = bodyLines
      .slice(i + 1, i + 4)
      .map((l) => l.trim())
      .join(" ");
    const hasUpcomingChoices = /(?:^|\s)\(?[AaBbCcDd]\s*[.)]/.test(
      `${line} ${nextLookahead}`
    );

    const looseQMatch =
      line.match(/^(?:q(?:uestion)?|bài)\s*(\d+)\s*[:.)\-–]\s*(.+)$/i) ||
      line.match(/^\((\d+)\)\s*(.+)$/) ||
      (line.match(/^(\d+)\)\s*(.+)$/)) ||
      (hasUpcomingChoices || currentSection === "ESSAY" || currentSection === "LISTENING"
        ? line.match(/^(\d+)\.\s+(.+)$/)
        : null);

    if (
      looseQMatch &&
      !/^câu(?:\s+hỏi)?\s*\d+/i.test(line) &&
      !/^\d+\s*[–\-]\s*[A-Z]\b/.test(line)
    ) {
      flushCurrentQHint();
      currentQNum++;
      let stem = looseQMatch[2].trim();

      // Kiểm tra đáp án gắn ngay cuối đề bài kiểu: "... (Đáp án: B)" hoặc "[Ans: C]"
      const inlineAnsMatch = stem.match(
        /[\[(]\s*(?:đáp\s*án|ans(?:wer)?|key)\s*[:.=]?\s*([A-D])\s*[\])]\s*$/i
      );
      let inlineAnsLetter: ChoiceLabel | null = null;
      if (inlineAnsMatch) {
        inlineAnsLetter = inlineAnsMatch[1].toUpperCase() as ChoiceLabel;
        stem = stem.slice(0, inlineAnsMatch.index).trim();
        changesForCurrentQ.add(
          `Tách đáp án ${inlineAnsLetter} ghi inline trong câu hỏi`
        );
      }

      changesForCurrentQ.add(
        `Chuẩn hóa đánh số câu #${looseQMatch[1]} → "Câu ${currentQNum}:"`
      );
      normalizedLines.push(`Câu ${currentQNum}: ${stem}`);
      if (inlineAnsLetter) {
        normalizedLines.push(`Đáp án: ${inlineAnsLetter}`);
      }
      continue;
    }

    if (/^(?:câu(?:\s+hỏi)?|question)\s*(\d+)\s*[:.)\-–]?\s*/i.test(line)) {
      flushCurrentQHint();
      currentQNum++;
    }

    // 4. Tách nhiều phương án trên cùng 1 dòng ("A. x  B. y  C. z  D. w")
    const splitRes = splitInlineChoicesIfNeeded(line);
    if (splitRes.splitApplied && currentQNum > 0) {
      changesForCurrentQ.add("Tách các lựa chọn A/B/C/D bị dính trên cùng 1 dòng");
    }

    for (const subRaw of splitRes.lines) {
      let sub = subRaw.trim();
      if (!sub) continue;

      // Check markers like "*A. foo", "A*. foo", "(a) foo", "a) foo", AI bold token, "(correct)" / "(đúng)"
      let hasStarOrHint = false;
      if (sub.includes(AI_CHOICE_HINT_TOKEN)) {
        hasStarOrHint = true;
        sub = sub.replaceAll(AI_CHOICE_HINT_TOKEN, "").trim();
      }
      if (/^\*\s*([A-Da-d])\s*[.)]/.test(sub)) {
        hasStarOrHint = true;
        sub = sub.replace(/^\*\s*/, "").trim();
      }
      if (/^([A-Da-d])\s*\*\s*[.)]/.test(sub)) {
        hasStarOrHint = true;
        sub = sub.replace(/^([A-Da-d])\s*\*/, "$1").trim();
      }
      if (/\s+(?:\*|[\[(](?:đúng|correct|ans|key)[\])])$/i.test(sub)) {
        hasStarOrHint = true;
        sub = sub
          .replace(/\s+(?:\*|[\[(](?:đúng|correct|ans|key)[\])])$/i, "")
          .trim();
      }

      // Chuẩn hóa "(a) text" / "a) text" / "a. text" -> "A. text"
      const cMatch = sub.match(/^\(?([A-Da-d])\)?\s*[.)]\s+(.+)$/);
      if (cMatch) {
        const upper = cMatch[1].toUpperCase() as ChoiceLabel;
        if (sub !== `${upper}. ${cMatch[2]}` && currentQNum > 0) {
          changesForCurrentQ.add(
            `Chuẩn hóa ký hiệu lựa chọn → "${upper}."`
          );
        }
        if (hasStarOrHint && currentQNum > 0) {
          boldCandidatesForCurrentQ.push(upper);
        }
        normalizedLines.push(`${upper}. ${cMatch[2]}`);
        continue;
      }

      normalizedLines.push(sub);
    }
  }

  flushCurrentQHint();

  return {
    normalizedLines,
    questionChangesByOrder,
    ambiguousBoldQuestions,
    matchingAnswerLines: [],
  };
}

/**
 * Tùy chọn nâng cao: gọi Google Gemini API nếu biến môi trường GEMINI_API_KEY được cấu hình
 * và bước chuẩn hóa cục bộ vẫn còn câu hỏi lỗi hoặc không tách được hết.
 */
async function tryGeminiRefine(params: {
  rawTextSample: string;
  fileType: ParseResult["fileType"];
  expectedMinCount: number;
}): Promise<ParsedQuestion[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);

  try {
    const prompt = [
      "You are an exam parser assistant for an English learning website (Learn on FBU).",
      "Convert the following messy raw exam text into clean structured JSON.",
      "CRITICAL RULES:",
      "1. NEVER invent, guess, or alter correct answers. If a question has NO clear answer key in the source text, set correctOption=null (or essaySampleAnswer='') and set uncertain=true with uncertaintyReason in Vietnamese.",
      "2. Preserve ALL original questions without dropping or inventing new questions.",
      "3. Allowed questionType values: MULTIPLE_CHOICE, ESSAY, LISTENING, MATCHING.",
      "4. Output ONLY valid JSON array of question objects with fields: index, questionType, content, choices ([{label:'A'|'B'|'C'|'D', content}]), correctOption, essaySubtype ('EN_TO_VI'|'VI_TO_EN'|'SENTENCE_REWRITE'|null), essaySampleAnswer, matchingPairs ([{id,left,right}]), explanation, aiChanges (string[] in Vietnamese), aiUncertain (boolean), aiUncertaintyReason (string).",
      "",
      "RAW EXAM TEXT:",
      params.rawTextSample.slice(0, 18000),
    ].join("\n");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawJsonText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) return null;

    const arr = JSON.parse(rawJsonText);
    if (!Array.isArray(arr) || arr.length === 0) return null;
    if (params.expectedMinCount > 0 && arr.length < params.expectedMinCount) {
      return null;
    }

    const mapped: ParsedQuestion[] = arr
      .slice(0, MAX_QUESTIONS_PER_FILE)
      .map((item: Record<string, unknown>, idx: number) => {
        const qType = (
          ["MULTIPLE_CHOICE", "ESSAY", "LISTENING", "MATCHING"].includes(
            String(item.questionType)
          )
            ? String(item.questionType)
            : "MULTIPLE_CHOICE"
        ) as QuestionKind;
        const choices: ParsedChoice[] = Array.isArray(item.choices)
          ? (item.choices as Array<{ label?: string; content?: string }>)
              .filter((c) => c && CHOICE_LABELS.includes(String(c.label) as ChoiceLabel))
              .map((c) => ({
                label: String(c.label) as ChoiceLabel,
                content: String(c.content || "").trim(),
              }))
          : [];
        const corr =
          typeof item.correctOption === "string" &&
          CHOICE_LABELS.includes(item.correctOption as ChoiceLabel)
            ? (item.correctOption as ChoiceLabel)
            : null;
        const changes = Array.isArray(item.aiChanges)
          ? (item.aiChanges as unknown[]).map((x) => String(x)).filter(Boolean)
          : ["AI Gemini chuẩn hóa cấu trúc câu hỏi từ file gốc"];

        return validateParsedQuestion({
          index: idx + 1,
          sourceLabel: `Câu ${idx + 1} (AI)`,
          questionType: qType,
          content: String(item.content || "").trim(),
          choices,
          correctOption: corr,
          essaySubtype: (
            ["EN_TO_VI", "VI_TO_EN", "SENTENCE_REWRITE"].includes(
              String(item.essaySubtype)
            )
              ? String(item.essaySubtype)
              : null
          ) as EssaySubtypeKind | null,
          essaySampleAnswer:
            typeof item.essaySampleAnswer === "string"
              ? item.essaySampleAnswer
              : undefined,
          matchingPairs: Array.isArray(item.matchingPairs)
            ? (item.matchingPairs as Array<{ id?: string; left?: string; right?: string }>).map(
                (p, pIdx) => ({
                  id: String(p.id || pIdx + 1),
                  left: String(p.left || "").trim(),
                  right: String(p.right || "").trim(),
                })
              )
            : undefined,
          explanation:
            typeof item.explanation === "string" ? item.explanation : "",
          aiNormalized: true,
          aiChanges: changes,
          aiUncertain: Boolean(item.aiUncertain),
          aiUncertaintyReason:
            typeof item.aiUncertaintyReason === "string"
              ? item.aiUncertaintyReason
              : undefined,
        });
      });

    return mapped;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function runAiExamImportNormalizer(params: {
  ext: "docx" | "pdf" | "pptx" | "xlsx" | "csv";
  buffer: Buffer;
  strictResult: ParseResult;
}): Promise<ParseResult> {
  const { ext, buffer, strictResult } = params;
  const strictCount = strictResult.questions.length;

  let rawLines: string[] = [];
  try {
    rawLines = await extractRawTextLines({ ext, buffer });
  } catch {
    return strictResult;
  }
  if (rawLines.length === 0) return strictResult;

  const extracted = extractAnswerKeySection(rawLines);
  const bundle = preprocessMessyLines(extracted.bodyLines);
  const heuristicParsed = parseQuestionTextLines(bundle.normalizedLines);

  let engine: AiImportReport["engine"] = "heuristic";
  let candidates: ParsedQuestion[] = heuristicParsed.questions.map((q, idx) => {
    const qOrder = idx + 1;
    const changes = [...(bundle.questionChangesByOrder.get(qOrder) || [])];
    let correctOption = q.correctOption;
    let essaySampleAnswer = q.essaySampleAnswer;
    let essaySubtype = q.essaySubtype;
    let aiUncertain = false;
    let aiUncertaintyReason: string | undefined;

    if (
      (q.questionType === "MULTIPLE_CHOICE" || q.questionType === "LISTENING") &&
      !correctOption &&
      extracted.mcKeys.has(qOrder)
    ) {
      correctOption = extracted.mcKeys.get(qOrder) || null;
      if (correctOption) {
        changes.push(`Gắn đáp án đúng "${correctOption}" từ bảng Đáp án cuối file`);
      }
    }

    if (
      q.questionType === "ESSAY" &&
      !essaySampleAnswer &&
      extracted.essayKeys.has(qOrder)
    ) {
      essaySampleAnswer = extracted.essayKeys.get(qOrder);
      changes.push("Gắn đáp án mẫu Tự luận từ bảng Đáp án cuối file");
    }

    if (
      q.questionType === "ESSAY" &&
      !essaySubtype
    ) {
      if (/\b(?:dịch|translate|việt\s*lại|vietnamese)\b/i.test(q.content)) {
        if (/english|anh/i.test(q.content)) {
          essaySubtype = "VI_TO_EN";
          changes.push("Gợi ý dạng Tự luận: Việt → Anh");
        } else {
          essaySubtype = "EN_TO_VI";
          changes.push("Gợi ý dạng Tự luận: Anh → Việt");
        }
      } else if (/rewrite|viết\s*lại/i.test(q.content)) {
        essaySubtype = "SENTENCE_REWRITE";
        changes.push("Gợi ý dạng Tự luận: Viết lại câu");
      } else {
        aiUncertain = true;
        aiUncertaintyReason =
          "AI chưa chắc chắn dạng Tự luận (Anh→Việt / Việt→Anh / Viết lại câu) — giáo viên vui lòng chọn chính xác.";
      }
    }

    if (bundle.ambiguousBoldQuestions.has(qOrder) && !correctOption) {
      aiUncertain = true;
      aiUncertaintyReason =
        "File gốc đánh dấu/in đậm nhiều hơn 1 phương án nên AI không tự chọn — giáo viên vui lòng chọn đáp án đúng.";
    } else if (
      (q.questionType === "MULTIPLE_CHOICE" || q.questionType === "LISTENING") &&
      !correctOption
    ) {
      aiUncertain = true;
      aiUncertaintyReason =
        "Chưa tìm thấy đáp án đúng trong file gốc (AI không tự bịa đáp án) — giáo viên cần chọn đáp án đúng.";
    } else if (q.questionType === "ESSAY" && !essaySampleAnswer?.trim()) {
      aiUncertain = true;
      aiUncertaintyReason =
        "Chưa có đáp án mẫu cho câu Tự luận trong file gốc — giáo viên tự nhập đáp án mẫu.";
    }

    const updated = validateParsedQuestion({
      ...q,
      correctOption,
      essaySampleAnswer,
      essaySubtype,
      aiNormalized: changes.length > 0 || aiUncertain,
      aiChanges: changes.length > 0 ? changes : undefined,
      aiUncertain,
      aiUncertaintyReason,
    });

    if (updated.errors.length > 0 && !updated.aiUncertain) {
      updated.aiUncertain = true;
      updated.aiUncertaintyReason = updated.errors[0];
    }
    return updated;
  });

  // Nếu vẫn chưa tách được câu hoặc còn nhiều lỗi và server có GEMINI_API_KEY, gọi Gemini tinh chỉnh thêm
  const remainingErrorCount = candidates.filter((q) => q.errors.length > 0).length;
  if (
    process.env.GEMINI_API_KEY &&
    (candidates.length === 0 ||
      (strictCount > 0 && candidates.length < strictCount) ||
      remainingErrorCount > Math.ceil(candidates.length * 0.4))
  ) {
    const geminiQuestions = await tryGeminiRefine({
      rawTextSample: rawLines.join("\n"),
      fileType: ext,
      expectedMinCount: strictCount,
    });
    if (geminiQuestions && geminiQuestions.length > 0) {
      candidates = geminiQuestions;
      engine = candidates.some((q) => q.aiChanges?.length) ? "hybrid" : "gemini";
    }
  }

  // So sánh chất lượng giữa parser chuẩn và AI Normalizer:
  // Không bao giờ trả về kết quả tệ hơn parser chuẩn (hoặc làm mất câu hợp lệ).
  if (candidates.length === 0) {
    return strictResult;
  }

  const strictValidCount = strictResult.questions.filter(
    (q) => q.errors.length === 0
  ).length;
  const aiValidCount = candidates.filter((q) => q.errors.length === 0).length;

  const aiImproved =
    strictCount === 0 ||
    candidates.length > strictCount ||
    aiValidCount > strictValidCount;

  if (!aiImproved) {
    return strictResult;
  }

  const repairedCount = candidates.filter((q) => q.aiNormalized).length;
  const uncertainCount = candidates.filter(
    (q) => q.aiUncertain || q.errors.length > 0
  ).length;

  const highlights: string[] = [];
  if (extracted.hadAnswerKeySection) {
    highlights.push(
      `Đã ghép đáp án từ bảng Đáp án cuối file (${extracted.mcKeys.size} câu Trắc nghiệm/Nghe, ${extracted.essayKeys.size} câu Tự luận).`
    );
  }
  const uniqueChangeTexts = new Set<string>();
  for (const q of candidates) {
    for (const c of q.aiChanges || []) {
      uniqueChangeTexts.add(c);
    }
  }
  for (const txt of Array.from(uniqueChangeTexts).slice(0, 4)) {
    highlights.push(txt);
  }

  const aiReport: AiImportReport = {
    aiAssisted: true,
    engine,
    summary: `AI đã chuẩn hóa ${candidates.length} câu hỏi (${repairedCount} câu được chỉnh lại cấu trúc/đáp án, ${uncertainCount} câu cần giáo viên xác nhận lại).`,
    originalStrictCount: strictCount,
    normalizedCount: candidates.length,
    repairedQuestionsCount: repairedCount,
    uncertainCount,
    highlights,
  };

  return {
    success: true,
    fileType: ext,
    questions: candidates,
    warnings: [
      ...heuristicParsed.warnings.filter(
        (w) => !w.includes("Đáp án") && !w.includes("chỉ mục")
      ),
    ],
    aiReport,
  };
}
