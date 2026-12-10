import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { Role } from "@prisma/client";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  generateRandomTempPassword,
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
} from "@/lib/auth/password";
import { checkClassJoinError } from "@/lib/class-service";
import {
  isLikelyPlainTextCsv,
  isZipMagicBytes,
  MAX_FILE_SIZE_BYTES,
} from "@/lib/parsers";
import { validateZipBufferSafety } from "@/lib/parsers/zip-safety";
import { parseCsvRows } from "@/lib/parsers/xlsx";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const MAX_IMPORT_USERS_ROWS = 1000;
const VALID_CLASS_CODE_RE = /^[A-Z0-9_-]{2,30}$/;
const VALID_USERNAME_RE = /^[A-Z0-9_-]{3,30}$/;

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((p) => p.text || "").join("").trim();
    }
    if ("result" in value && value.result !== undefined && value.result !== null) {
      return String(value.result).trim();
    }
  }
  return String(value).trim();
}

function parseRoleValue(raw: string): Role | null {
  const norm = normalizeHeader(raw);
  if (!norm || norm === "hocsinh" || norm === "sinhvien" || norm === "student" || norm === "hs" || norm === "sv") {
    return Role.STUDENT;
  }
  if (norm === "giaovien" || norm === "giangvien" || norm === "teacher" || norm === "gv") {
    return Role.TEACHER;
  }
  if (norm === "admin" || norm === "quantrivien" || norm === "quantri") {
    return Role.ADMIN;
  }
  return null;
}

export async function POST(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file Excel (.xlsx) hoặc CSV (.csv) để nhập danh sách." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `Dung lượng file (${(file.size / (1024 * 1024)).toFixed(
            2
          )} MB) vượt quá giới hạn tối đa ${Math.round(
            MAX_FILE_SIZE_BYTES / (1024 * 1024)
          )} MB.`,
        },
        { status: 400 }
      );
    }

    const filename = file.name.toLowerCase();
    if (!filename.endsWith(".xlsx") && !filename.endsWith(".csv")) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ nhập danh sách bằng file .xlsx hoặc .csv." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let rows: string[][] = [];

    if (filename.endsWith(".csv")) {
      if (!isLikelyPlainTextCsv(buffer)) {
        return NextResponse.json(
          { error: "Nội dung tệp không phải văn bản CSV hợp lệ." },
          { status: 400 }
        );
      }
      rows = parseCsvRows(buffer.toString("utf8"));
    } else {
      if (!isZipMagicBytes(buffer)) {
        return NextResponse.json(
          { error: "Nội dung tệp không khớp chữ ký ZIP chuẩn của Excel (.xlsx)." },
          { status: 400 }
        );
      }
      const zipCheck = await validateZipBufferSafety(buffer);
      if (!zipCheck.ok) {
        return NextResponse.json({ error: zipCheck.error }, { status: 400 });
      }
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return NextResponse.json(
          { error: "File Excel không có trang tính nào." },
          { status: 400 }
        );
      }
      let rowExceeded = false;
      sheet.eachRow({ includeEmpty: false }, (row) => {
        if (rows.length > MAX_IMPORT_USERS_ROWS + 1) {
          rowExceeded = true;
          return;
        }
        const vals: string[] = [];
        const maxCol = Math.min(Math.max(row.cellCount, 4), 20);
        for (let col = 1; col <= maxCol; col++) {
          vals.push(getCellText(row.getCell(col).value));
        }
        if (vals.some(Boolean)) rows.push(vals);
      });
      if (rowExceeded || rows.length - 1 > MAX_IMPORT_USERS_ROWS) {
        return NextResponse.json(
          {
            error: `Mỗi lần nhập chỉ hỗ trợ tối đa ${MAX_IMPORT_USERS_ROWS} dòng tài khoản. Vui lòng chia nhỏ tệp.`,
          },
          { status: 400 }
        );
      }
    }

    if (rows.length < 2) {
      return NextResponse.json(
        { error: "File danh sách không có dữ liệu (cần dòng tiêu đề và ít nhất 1 dòng tài khoản)." },
        { status: 400 }
      );
    }
    if (rows.length - 1 > MAX_IMPORT_USERS_ROWS) {
      return NextResponse.json(
        {
          error: `Mỗi lần nhập chỉ hỗ trợ tối đa ${MAX_IMPORT_USERS_ROWS} dòng tài khoản. Vui lòng chia nhỏ tệp.`,
        },
        { status: 400 }
      );
    }

    const headers = rows[0].map(normalizeHeader);
    const colName = headers.findIndex((h) => h === "hoten" || h === "hovaten" || h === "fullname" || h === "name");
    const colMssv = headers.findIndex((h) => h === "mssv" || h === "masinhvien" || h === "tendangnhap" || h === "username" || h === "ma");
    const colClass = headers.findIndex((h) => h === "lop" || h === "class" || h === "malop");
    const colRole = headers.findIndex((h) => h === "vaitro" || h === "role");

    const missing: string[] = [];
    if (colName === -1) missing.push("Họ tên");
    if (colMssv === -1) missing.push("MSSV");
    if (missing.length > 0) {
      return NextResponse.json(
        {
          error: `Thiếu cột bắt buộc: ${missing.join(", ")}. File cần có các cột: Họ tên, MSSV, Lớp, Vai trò.`,
        },
        { status: 400 }
      );
    }

    const existingUsers = await prisma.user.findMany({
      select: { username: true },
    });
    const existingSet = new Set(existingUsers.map((u) => u.username.toUpperCase()));

    const createdAccounts: Array<{
      fullName: string;
      username: string;
      defaultPassword: string;
      classCode: string;
      role: Role;
    }> = [];
    const errors: Array<{ row: number; reason: string }> = [];

    const uniqueValidClassCodes = new Set<string>();
    for (let i = 1; i < rows.length; i++) {
      const rawCls = colClass !== -1 ? (rows[i][colClass] || "").trim().toUpperCase() : "";
      if (!rawCls) continue;
      for (const code of rawCls.split(/[,;]/).map((c) => c.trim().toUpperCase()).filter(Boolean)) {
        if (VALID_CLASS_CODE_RE.test(code)) {
          uniqueValidClassCodes.add(code);
        }
      }
    }
    if (uniqueValidClassCodes.size > 0) {
      await prisma.class.createMany({
        data: Array.from(uniqueValidClassCodes).map((code) => ({
          code,
          name: `Lớp ${code}`,
        })),
        skipDuplicates: true,
      });
    }

    for (let i = 1; i < rows.length; i++) {
      const rowNum = i + 1;
      const cells = rows[i];
      const fullName = normalizeVietnameseFullName((cells[colName] || "").slice(0, 120));
      const rawUsername = (cells[colMssv] || "").trim();
      const classCode = colClass !== -1 ? (cells[colClass] || "").trim().toUpperCase() : "";
      const rawRole = colRole !== -1 ? (cells[colRole] || "").trim() : "";

      if (!fullName) {
        errors.push({ row: rowNum, reason: "Thiếu Họ tên." });
        continue;
      }
      if (!rawUsername) {
        errors.push({ row: rowNum, reason: `Thiếu MSSV cho "${fullName}".` });
        continue;
      }

      const username = normalizeUsername(rawUsername);
      if (!VALID_USERNAME_RE.test(username)) {
        errors.push({
          row: rowNum,
          reason: `MSSV / tên đăng nhập "${username}" không hợp lệ (chỉ gồm A-Z, 0-9, '-' hoặc '_', dài 3–30 ký tự).`,
        });
        continue;
      }
      if (existingSet.has(username)) {
        errors.push({
          row: rowNum,
          reason: `MSSV / tên đăng nhập "${username}" đã tồn tại.`,
        });
        continue;
      }

      const parsedClassCodes = classCode
        ? classCode
            .split(/[,;]/)
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean)
        : [];
      const invalidClassCode = parsedClassCodes.find((c) => !VALID_CLASS_CODE_RE.test(c));
      if (invalidClassCode) {
        errors.push({
          row: rowNum,
          reason: `Mã lớp "${invalidClassCode}" không hợp lệ (chỉ gồm chữ cái không dấu, số, '-' hoặc '_', dài 2–30 ký tự).`,
        });
        continue;
      }

      const parsedRole = parseRoleValue(rawRole);
      if (!parsedRole) {
        errors.push({
          row: rowNum,
          reason: `Vai trò "${rawRole}" không hợp lệ (dùng Học sinh, Giáo viên hoặc Admin).`,
        });
        continue;
      }

      const defaultPassword = generateRandomTempPassword(10);
      const passwordHash = await hashPassword(defaultPassword);

      try {
        await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              fullName,
              username,
              passwordHash,
              role: parsedRole,
              status: "ACTIVE",
              approvedAt: new Date(),
              isDefaultPassword: true,
              mustChangePassword: true,
            },
          });

          if (parsedClassCodes.length > 0) {
            for (const code of parsedClassCodes) {
              const cls = await tx.class.upsert({
                where: { code },
                update: {},
                create: { code, name: `Lớp ${code}` },
                select: { id: true },
              });
              await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${cls.id} FOR UPDATE`;
              const freshCls = await tx.class.findUniqueOrThrow({
                where: { id: cls.id },
                include: {
                  _count: {
                    select: {
                      enrollments: { where: { student: { isTestAccount: false } } },
                    },
                  },
                },
              });
              if (parsedRole === Role.STUDENT) {
                const joinErr = checkClassJoinError({
                  code: freshCls.code,
                  isOpen: freshCls.isOpen,
                  maxCapacity: freshCls.maxCapacity,
                  currentCount: freshCls._count.enrollments,
                });
                if (joinErr) {
                  throw new Error(`CLASS_CAPACITY:${joinErr}`);
                }
              }
              await tx.classEnrollment.upsert({
                where: {
                  classId_studentId: { classId: freshCls.id, studentId: user.id },
                },
                update: {},
                create: { classId: freshCls.id, studentId: user.id },
              });
            }
          }
        });
      } catch (rowErr) {
        if (rowErr instanceof Error && rowErr.message.startsWith("CLASS_CAPACITY:")) {
          errors.push({
            row: rowNum,
            reason: rowErr.message.slice("CLASS_CAPACITY:".length),
          });
          continue;
        }
        throw rowErr;
      }

      existingSet.add(username);
      createdAccounts.push({
        fullName,
        username,
        defaultPassword,
        classCode: classCode || "—",
        role: parsedRole,
      });
    }

    if (createdAccounts.length > 0) {
      revalidateTag("classes", { expire: 0 });
    }

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ADMIN_IMPORT_USERS",
      detail: `Import hàng loạt: tạo ${createdAccounts.length} tài khoản, lỗi/bỏ qua ${errors.length} dòng`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      createdCount: createdAccounts.length,
      errorCount: errors.length,
      createdAccounts,
      errors,
    });
  } catch (err) {
    console.error("Import users error:", err);
    return NextResponse.json(
      { error: "Không thể xử lý file import tài khoản. Vui lòng kiểm tra định dạng file." },
      { status: 500 }
    );
  }
}
