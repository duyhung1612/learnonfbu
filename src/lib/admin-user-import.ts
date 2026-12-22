import { Role } from "@prisma/client";

export const IMPORT_USERNAME_RE = /^[A-Z0-9._-]{2,30}$/;

/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu, giữ khoảng trắng đơn
 * để so khớp tên cột, tên vai trò và tên lớp tiếng Anh.
 */
export function normalizeImportKey(raw: string): string {
  return raw
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Chuẩn hóa chuỗi về dạng liền mạch không dấu không khoảng trắng.
 */
export function compactImportKey(raw: string): string {
  return normalizeImportKey(raw).replace(/\s+/g, "");
}

export const CLASS_ALIAS_TO_CODE: Record<string, string> = {
  // Tiếng Anh 1 -> TA1
  ta1: "TA1",
  "ta 1": "TA1",
  "tieng anh 1": "TA1",
  "tieng anh 01": "TA1",
  "tieng anh co ban 1": "TA1",
  "tieng anh tong quat 1": "TA1",
  "lop tieng anh 1": "TA1",
  "lop ta1": "TA1",
  "lop ta 1": "TA1",
  dta0407: "TA1",

  // Tiếng Anh 2 -> TA2
  ta2: "TA2",
  "ta 2": "TA2",
  "tieng anh 2": "TA2",
  "tieng anh 02": "TA2",
  "tieng anh co ban 2": "TA2",
  "tieng anh tong quat 2": "TA2",
  "lop tieng anh 2": "TA2",
  "lop ta2": "TA2",
  "lop ta 2": "TA2",
  dta0408: "TA2",

  // Tiếng Anh 3 -> TA3
  ta3: "TA3",
  "ta 3": "TA3",
  "tieng anh 3": "TA3",
  "tieng anh 03": "TA3",
  "tieng anh co ban 3": "TA3",
  "tieng anh tong quat 3": "TA3",
  "lop tieng anh 3": "TA3",
  "lop ta3": "TA3",
  "lop ta 3": "TA3",
  dta0409: "TA3",

  // Tiếng Anh chuyên ngành 1 -> CN01
  cn01: "CN01",
  "cn 01": "CN01",
  cn1: "CN01",
  "cn 1": "CN01",
  "tieng anh chuyen nganh 1": "CN01",
  "tieng anh chuyen nganh 01": "CN01",
  "ta chuyen nganh 1": "CN01",
  "ta chuyen nganh 01": "CN01",
  "tacn 1": "CN01",
  "tacn 01": "CN01",
  tacn1: "CN01",
  tacn01: "CN01",
  "chuyen nganh 1": "CN01",
  "chuyen nganh 01": "CN01",
  "lop tieng anh chuyen nganh 1": "CN01",
  "lop cn01": "CN01",
  "tieng anh 4": "CN01",
  ta4: "CN01",
  "ta 4": "CN01",

  // Tiếng Anh chuyên ngành 2 -> CN02
  cn02: "CN02",
  "cn 02": "CN02",
  cn2: "CN02",
  "cn 2": "CN02",
  "tieng anh chuyen nganh 2": "CN02",
  "tieng anh chuyen nganh 02": "CN02",
  "ta chuyen nganh 2": "CN02",
  "ta chuyen nganh 02": "CN02",
  "tacn 2": "CN02",
  "tacn 02": "CN02",
  tacn2: "CN02",
  tacn02: "CN02",
  "chuyen nganh 2": "CN02",
  "chuyen nganh 02": "CN02",
  "lop tieng anh chuyen nganh 2": "CN02",
  "lop cn02": "CN02",
  "tieng anh 5": "CN02",
  ta5: "CN02",
  "ta 5": "CN02",

  // Tiếng Anh chuyên ngành CNTT -> CN-CNTT1
  "cn cntt1": "CN-CNTT1",
  "cn cntt 1": "CN-CNTT1",
  "cn cntt": "CN-CNTT1",
  cncntt1: "CN-CNTT1",
  cncntt: "CN-CNTT1",
  "tieng anh chuyen nganh cntt": "CN-CNTT1",
  "tieng anh chuyen nganh cntt 1": "CN-CNTT1",
  "tieng anh chuyen nganh cntt1": "CN-CNTT1",
  "tieng anh chuyen nganh cong nghe thong tin": "CN-CNTT1",
  "tieng anh chuyen nganh cong nghe thong tin 1": "CN-CNTT1",
  "ta chuyen nganh cntt": "CN-CNTT1",
  "ta chuyen nganh cntt 1": "CN-CNTT1",
  "ta chuyen nganh cong nghe thong tin": "CN-CNTT1",
  "ta chuyen nganh cong nghe thong tin 1": "CN-CNTT1",
  "tacn cntt": "CN-CNTT1",
  "tacn cntt 1": "CN-CNTT1",
  tacncntt1: "CN-CNTT1",
  "tacn cong nghe thong tin": "CN-CNTT1",
  "tacn cong nghe thong tin 1": "CN-CNTT1",
  "chuyen nganh cntt": "CN-CNTT1",
  "chuyen nganh cntt 1": "CN-CNTT1",
  "chuyen nganh cntt1": "CN-CNTT1",
  "chuyen nganh cong nghe thong tin": "CN-CNTT1",
  "chuyen nganh cong nghe thong tin 1": "CN-CNTT1",
  "lop tieng anh chuyen nganh cntt": "CN-CNTT1",
  "lop cn cntt1": "CN-CNTT1",
  "tieng anh cntt": "CN-CNTT1",
  "tieng anh cntt 1": "CN-CNTT1",
  "tieng anh cntt1": "CN-CNTT1",
  "tieng anh cong nghe thong tin": "CN-CNTT1",
  "tieng anh cong nghe thong tin 1": "CN-CNTT1",
  "ta cntt": "CN-CNTT1",
  "ta cntt 1": "CN-CNTT1",
  "ta cntt1": "CN-CNTT1",
  cntt: "CN-CNTT1",
  "cntt 1": "CN-CNTT1",
  cntt1: "CN-CNTT1",

  // Tin học 1 -> TIN1
  tin1: "TIN1",
  "tin 1": "TIN1",
  tin01: "TIN1",
  "tin 01": "TIN1",
  th1: "TIN1",
  "th 1": "TIN1",
  th01: "TIN1",
  "th 01": "TIN1",
  "tin hoc 1": "TIN1",
  "tin hoc 01": "TIN1",
  "lop tin hoc 1": "TIN1",
  "lop tin hoc 01": "TIN1",
  "lop tin 1": "TIN1",
  "lop tin1": "TIN1",
  "lop th1": "TIN1",
  "lop th 1": "TIN1",

  // Tin học 2 -> TIN2 (chỉ dùng cho Admin import / nhận diện đúng mã; Google Form KHÔNG tự duyệt TIN2 vì lớp có phí 20.000đ)
  tin2: "TIN2",
  "tin 2": "TIN2",
  tin02: "TIN2",
  "tin 02": "TIN2",
  th2: "TIN2",
  "th 2": "TIN2",
  th02: "TIN2",
  "th 02": "TIN2",
  "tin hoc 2": "TIN2",
  "tin hoc 02": "TIN2",
  "lop tin hoc 2": "TIN2",
  "lop tin hoc 02": "TIN2",
  "lop tin 2": "TIN2",
  "lop tin2": "TIN2",
  "lop th2": "TIN2",
  "lop th 2": "TIN2",
};

export interface ImportableClassOption {
  id: string;
  code: string;
  name: string;
  isOpen: boolean;
  maxCapacity: number;
  teacherId: string | null;
}

export type ResolveImportClassResult =
  | { ok: true; classes: ImportableClassOption[] }
  | { ok: false; unmatched: string[]; reasons: string[] };

function stripLeadingLop(normKey: string): string {
  return normKey.replace(/^lop\s+/, "").trim();
}

export function resolveImportClassTokens(
  rawCell: string,
  availableClasses: ImportableClassOption[]
): ResolveImportClassResult {
  const trimmed = rawCell.trim();
  if (!trimmed) {
    return { ok: true, classes: [] };
  }

  const tokens = trimmed
    .split(/[,;\r\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return { ok: true, classes: [] };
  }

  const resolved: ImportableClassOption[] = [];
  const seenIds = new Set<string>();
  const unmatched: string[] = [];
  const reasons: string[] = [];

  const addResolved = (cls: ImportableClassOption) => {
    if (!seenIds.has(cls.id)) {
      seenIds.add(cls.id);
      resolved.push(cls);
    }
  };

  for (const token of tokens) {
    const upperNoSpace = token.replace(/\s+/g, "").toUpperCase();
    const norm = normalizeImportKey(token);
    const compact = compactImportKey(token);

    // 1. Exact code match or unique compact code match
    const exactCodeMatch = availableClasses.find(
      (c) => c.code.trim().toUpperCase() === upperNoSpace
    );
    if (exactCodeMatch) {
      addResolved(exactCodeMatch);
      continue;
    }

    const compactCodeMatches = availableClasses.filter(
      (c) => compactImportKey(c.code) === compact
    );
    if (compactCodeMatches.length === 1) {
      addResolved(compactCodeMatches[0]);
      continue;
    }

    // 2. Prefix code or alias match for formats like "CODE — Name", "Tiếng Anh 1 (TA1)", "Tiếng Anh 1 - Cơ bản"
    const prefixPart = token.split(/\s*(?:—|–|\s-\s|\()\s*/)[0]?.trim() || "";
    if (prefixPart && prefixPart !== token) {
      const prefixUpper = prefixPart.replace(/\s+/g, "").toUpperCase();
      const prefixMatch = availableClasses.find(
        (c) => c.code.trim().toUpperCase() === prefixUpper
      );
      if (prefixMatch) {
        addResolved(prefixMatch);
        continue;
      }
    }

    // 2b. Check parenthesized code/alias like "Tiếng Anh chuyên ngành CNTT (CN-CNTT1)"
    const parenMatches = token.match(/\(([^)]+)\)/g);
    if (parenMatches) {
      let matchedFromParen = false;
      for (const rawParen of parenMatches) {
        const inner = rawParen.slice(1, -1).trim();
        if (!inner) continue;
        const innerUpper = inner.replace(/\s+/g, "").toUpperCase();
        const innerCompact = compactImportKey(inner);
        const innerNorm = normalizeImportKey(inner);
        const parenCodeMatch =
          availableClasses.find((c) => c.code.trim().toUpperCase() === innerUpper) ||
          (() => {
            const cMatches = availableClasses.filter(
              (c) => compactImportKey(c.code) === innerCompact
            );
            return cMatches.length === 1 ? cMatches[0] : undefined;
          })();
        if (parenCodeMatch) {
          addResolved(parenCodeMatch);
          matchedFromParen = true;
          break;
        }
        const parenAlias =
          CLASS_ALIAS_TO_CODE[innerNorm] || CLASS_ALIAS_TO_CODE[innerCompact];
        if (parenAlias) {
          const targetUpper = parenAlias.toUpperCase();
          const aliasMatched = availableClasses.find(
            (c) => c.code.trim().toUpperCase() === targetUpper
          );
          if (aliasMatched) {
            addResolved(aliasMatched);
            matchedFromParen = true;
            break;
          }
        }
      }
      if (matchedFromParen) continue;
    }

    // 3. Canonical alias lookup (full token or prefix before separator/parenthesis)
    const prefixNorm = prefixPart ? normalizeImportKey(prefixPart) : "";
    const prefixCompact = prefixPart ? compactImportKey(prefixPart) : "";
    const aliasCode =
      CLASS_ALIAS_TO_CODE[norm] ||
      CLASS_ALIAS_TO_CODE[compact] ||
      (prefixNorm ? CLASS_ALIAS_TO_CODE[prefixNorm] : undefined) ||
      (prefixCompact ? CLASS_ALIAS_TO_CODE[prefixCompact] : undefined);
    if (aliasCode) {
      const targetUpper = aliasCode.toUpperCase();
      const aliasMatched = availableClasses.find(
        (c) => c.code.trim().toUpperCase() === targetUpper
      );
      if (aliasMatched) {
        addResolved(aliasMatched);
      } else {
        unmatched.push(token);
        reasons.push(
          `Lớp "${token}" khớp mã ${aliasCode} nhưng lớp ${aliasCode} chưa có trên hệ thống.`
        );
      }
      continue;
    }

    // 4. Exact normalized class name match (with optional leading "lop ")
    const tokenNameNoLop = stripLeadingLop(norm);
    const nameMatches = availableClasses.filter((c) => {
      const clsNorm = normalizeImportKey(c.name);
      return (
        clsNorm === norm ||
        stripLeadingLop(clsNorm) === tokenNameNoLop
      );
    });
    if (nameMatches.length === 1) {
      addResolved(nameMatches[0]);
      continue;
    }
    if (nameMatches.length > 1) {
      unmatched.push(token);
      reasons.push(
        `Tên lớp "${token}" trùng với nhiều lớp (${nameMatches
          .map((c) => c.code)
          .join(", ")}), vui lòng ghi rõ mã lớp.`
      );
      continue;
    }

    // 5. Unmatched
    unmatched.push(token);
    reasons.push(`Không tìm thấy lớp phù hợp cho "${token}".`);
  }

  if (unmatched.length > 0) {
    return { ok: false, unmatched, reasons };
  }

  return { ok: true, classes: resolved };
}

export interface ImportColumnIndices {
  colName: number;
  colMssv: number;
  colEmail: number;
  colMajor: number;
  colClass: number;
  colRole: number;
}

export function detectImportColumns(headerRow: string[]): ImportColumnIndices {
  const compactHeaders = headerRow.map((h) => compactImportKey(h));

  const findFirst = (predicate: (h: string) => boolean) =>
    compactHeaders.findIndex(predicate);

  const colName = findFirst(
    (h) =>
      ["hoten", "hovaten", "fullname", "name", "tensinhvien", "tentaikhoan"].includes(h) ||
      h.startsWith("hovaten") ||
      h.startsWith("hoten")
  );

  const colMssv = findFirst(
    (h) =>
      [
        "mssv",
        "msv",
        "masinhvien",
        "masv",
        "tendangnhap",
        "username",
        "ma",
        "manguoidung",
        "magv",
        "magiangvien",
      ].includes(h) ||
      h.startsWith("mssv") ||
      h.startsWith("msv") ||
      h.startsWith("masinhvien") ||
      h.startsWith("masosinhvien") ||
      h.startsWith("masv") ||
      h.includes("tendangnhap")
  );

  const colEmail = findFirst(
    (h) =>
      [
        "gmail",
        "email",
        "diachigmail",
        "diachiemail",
        "mail",
        "gmailemail",
        "gmailnhanmatkhau",
        "emailnhanmatkhau",
      ].includes(h) ||
      h.startsWith("gmail") ||
      h.startsWith("email") ||
      h.startsWith("diachigmail") ||
      h.startsWith("diachiemail")
  );

  const colMajor = findFirst(
    (h) =>
      ["nganhhoc", "nganh", "chuyennganh", "major", "khoanganh"].includes(h) ||
      h.startsWith("nganhhoc")
  );

  const colClass = findFirst(
    (h) =>
      [
        "loptienganhmuonchon",
        "loptienganh",
        "loptinhoc",
        "loptinhocmuonchon",
        "lophoc",
        "lophocmuonchon",
        "lophocdangky",
        "lopmuonchon",
        "lopmuonhoc",
        "lopmuondangky",
        "lopbanmuonchon",
        "lopbanmuonhoc",
        "lop",
        "class",
        "malop",
        "lophocphan",
        "lophocphandangky",
        "lopdangky",
        "dangkylop",
        "tenlop",
        "danhsachlop",
        "lopmonmuonchon",
        "lopmonhoc",
        "monhocmuonchon",
        "monhocdangky",
        "chonmon",
      ].includes(h) ||
      (h.startsWith("lop") &&
        (h.includes("tienganh") ||
          h.includes("tinhoc") ||
          h.includes("chon") ||
          h.includes("hocphan") ||
          h.includes("muonhoc") ||
          h.includes("muondangky"))) ||
      h.startsWith("lophoc") ||
      h.startsWith("chonlop") ||
      h.startsWith("dangkylop")
  );

  const colRole = findFirst((h) =>
    ["vaitro", "role", "chucvu", "loaitaikhoan"].includes(h)
  );

  return { colName, colMssv, colEmail, colMajor, colClass, colRole };
}

export function parseImportRoleValue(raw: string): Role | null {
  const norm = compactImportKey(raw);
  if (
    !norm ||
    norm === "hocsinh" ||
    norm === "sinhvien" ||
    norm === "student" ||
    norm === "hs" ||
    norm === "sv"
  ) {
    return Role.STUDENT;
  }
  if (
    norm === "giaovien" ||
    norm === "giangvien" ||
    norm === "teacher" ||
    norm === "gv"
  ) {
    return Role.TEACHER;
  }
  if (
    norm === "admin" ||
    norm === "quantrivien" ||
    norm === "quantri" ||
    norm === "qtv"
  ) {
    return Role.ADMIN;
  }
  return null;
}
