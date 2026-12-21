import { NextResponse } from "next/server";
import { CACHE_TAGS, revalidateCacheTagsNow } from "@/lib/cache-revalidate";
import { Prisma, Role } from "@prisma/client";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import {
  generateRandomTempPassword,
  hashPassword,
  normalizeUsername,
  normalizeVietnameseFullName,
  validateRealVietnameseFullName,
} from "@/lib/auth/password";
import { normalizeAdminMajorInput } from "@/lib/admin-user-shared";
import {
  detectImportColumns,
  IMPORT_USERNAME_RE,
  parseImportRoleValue,
  resolveImportClassTokens,
} from "@/lib/admin-user-import";
import {
  checkClassJoinError,
  VISIBLE_ENROLLMENT_COUNT_SELECT,
} from "@/lib/class-service";
import {
  isValidEmailFormat,
  normalizeOptionalEmail,
  sendBulkAdminCreatedAccountEmails,
  type AdminCreatedAccountEmailInput,
} from "@/lib/email";
import {
  isLikelyPlainTextCsv,
  isZipMagicBytes,
} from "@/lib/parsers/file-signatures";
import { MAX_FILE_SIZE_BYTES } from "@/lib/parsers/types";
import { validateZipBufferSafety } from "@/lib/parsers/zip-safety";
import { parseCsvRows } from "@/lib/parsers/csv";
import { extractClientIpInfo, recordAccessLog } from "@/lib/access-log";

const MAX_IMPORT_USERS_ROWS = 1000;

function extractRichText(richText: Array<{ text?: string }>): string {
  return richText.map((p) => p.text || "").join("").trim();
}

function getCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    const obj = value as unknown as Record<string, unknown>;
    if ("text" in obj) {
      if (typeof obj.text === "string") {
        return obj.text.trim();
      }
      if (
        obj.text &&
        typeof obj.text === "object" &&
        "richText" in (obj.text as Record<string, unknown>) &&
        Array.isArray((obj.text as { richText?: Array<{ text?: string }> }).richText)
      ) {
        return extractRichText(
          (obj.text as { richText: Array<{ text?: string }> }).richText
        );
      }
    }
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return extractRichText(obj.richText as Array<{ text?: string }>);
    }
    if ("result" in obj && obj.result !== undefined && obj.result !== null) {
      return String(obj.result).trim();
    }
    if ("hyperlink" in obj && typeof obj.hyperlink === "string") {
      return obj.hyperlink.replace(/^mailto:/i, "").trim();
    }
  }
  return String(value).trim();
}

interface ParsedSheetRow {
  rowNum: number;
  cells: string[];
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
    let rows: ParsedSheetRow[] = [];

    if (filename.endsWith(".csv")) {
      if (!isLikelyPlainTextCsv(buffer)) {
        return NextResponse.json(
          { error: "Nội dung tệp không phải văn bản CSV hợp lệ." },
          { status: 400 }
        );
      }
      const csvRows = parseCsvRows(buffer.toString("utf8"));
      rows = csvRows.map((cells, idx) => ({
        rowNum: idx + 1,
        cells,
      }));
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
      const sheetColCount = Math.max(sheet.columnCount || 0, 6);
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rows.length > MAX_IMPORT_USERS_ROWS + 1) {
          rowExceeded = true;
          return;
        }
        const vals: string[] = [];
        const maxCol = Math.min(Math.max(sheetColCount, row.cellCount, 6), 20);
        for (let col = 1; col <= maxCol; col++) {
          vals.push(getCellText(row.getCell(col).value));
        }
        if (vals.some(Boolean)) {
          rows.push({ rowNum: rowNumber, cells: vals });
        }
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
        {
          error:
            "File danh sách không có dữ liệu (cần dòng tiêu đề và ít nhất 1 dòng tài khoản).",
        },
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

    const { colName, colMssv, colEmail, colMajor, colClass, colRole } =
      detectImportColumns(rows[0].cells);

    const missing: string[] = [];
    if (colName === -1) missing.push("Họ tên");
    if (colMssv === -1) missing.push("MSV");
    if (missing.length > 0) {
      return NextResponse.json(
        {
          error: `Thiếu cột bắt buộc: ${missing.join(
            ", "
          )}. File cần có các cột: Họ tên, MSV, Gmail, Ngành học, Lớp tiếng Anh muốn chọn, Vai trò.`,
        },
        { status: 400 }
      );
    }

    const [existingUsers, dbClasses] = await Promise.all([
      prisma.user.findMany({
        select: { username: true, email: true, fullName: true },
      }),
      prisma.class.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          isOpen: true,
          maxCapacity: true,
          teacherId: true,
        },
        orderBy: { code: "asc" },
      }),
    ]);

    const existingUsernameMap = new Map<
      string,
      { username: string; fullName: string }
    >();
    const existingEmailMap = new Map<
      string,
      { username: string; fullName: string }
    >();
    for (const u of existingUsers) {
      existingUsernameMap.set(u.username.trim().toUpperCase(), {
        username: u.username,
        fullName: u.fullName,
      });
      if (u.email) {
        existingEmailMap.set(u.email.trim().toLowerCase(), {
          username: u.username,
          fullName: u.fullName,
        });
      }
    }

    const createdInFileUsernames = new Map<string, number>();
    const createdInFileEmails = new Map<string, number>();

    interface CreatedImportAccount {
      userId: string;
      fullName: string;
      username: string;
      email: string | null;
      major: string | null;
      defaultPassword: string;
      classCode: string;
      classLabels: string[];
      role: Role;
      emailSent: boolean;
      emailStatus: string;
      emailError?: string;
    }

    const createdAccounts: CreatedImportAccount[] = [];
    const errors: Array<{ row: number; reason: string }> = [];

    for (let i = 1; i < rows.length; i++) {
      const { rowNum, cells } = rows[i];
      const rawFullName = (cells[colName] || "").slice(0, 120);
      const fullName = normalizeVietnameseFullName(rawFullName);
      const rawUsername = (cells[colMssv] || "").trim();
      const rawEmail = colEmail !== -1 ? (cells[colEmail] || "").trim() : "";
      const rawMajor = colMajor !== -1 ? (cells[colMajor] || "").trim() : "";
      const rawClassCell = colClass !== -1 ? (cells[colClass] || "").trim() : "";
      const rawRole = colRole !== -1 ? (cells[colRole] || "").trim() : "";

      const rowErrors: string[] = [];

      // 1. Họ tên
      const fullNameError = validateRealVietnameseFullName(fullName);
      if (fullNameError) {
        rowErrors.push(fullNameError);
      }

      // 2. MSSV / tên đăng nhập
      let username = "";
      if (!rawUsername) {
        rowErrors.push(
          fullName ? `Thiếu MSV cho "${fullName}".` : "Thiếu MSV."
        );
      } else {
        username = normalizeUsername(rawUsername);
        if (!IMPORT_USERNAME_RE.test(username)) {
          rowErrors.push(
            `MSV "${username}" không hợp lệ (chỉ gồm A-Z, 0-9, '.', '-' hoặc '_', dài 2–30 ký tự).`
          );
        } else {
          const dupDbUser = existingUsernameMap.get(username);
          const dupFileRow = createdInFileUsernames.get(username);
          if (dupDbUser) {
            rowErrors.push(
              `Trùng MSV "${username}" (đã tồn tại tài khoản ${dupDbUser.fullName}).`
            );
          } else if (dupFileRow !== undefined) {
            rowErrors.push(
              `Trùng MSV "${username}" với dòng ${dupFileRow} trong cùng file.`
            );
          }
        }
      }

      // 3. Gmail / Email
      let cleanEmail: string | null = null;
      if (rawEmail) {
        if (!isValidEmailFormat(rawEmail)) {
          rowErrors.push(`Gmail "${rawEmail}" không đúng định dạng.`);
        } else {
          cleanEmail = normalizeOptionalEmail(rawEmail);
          if (!cleanEmail) {
            rowErrors.push(`Gmail "${rawEmail}" không hợp lệ.`);
          } else {
            const dupDbEmail = existingEmailMap.get(cleanEmail);
            const dupFileEmailRow = createdInFileEmails.get(cleanEmail);
            if (dupDbEmail) {
              rowErrors.push(
                `Gmail "${cleanEmail}" đã thuộc về tài khoản ${dupDbEmail.fullName} (${dupDbEmail.username}).`
              );
            } else if (dupFileEmailRow !== undefined) {
              rowErrors.push(
                `Trùng Gmail "${cleanEmail}" với dòng ${dupFileEmailRow} trong cùng file.`
              );
            }
          }
        }
      }

      // 4. Ngành học
      const cleanMajor = normalizeAdminMajorInput(rawMajor);

      // 5. Vai trò
      const parsedRole = parseImportRoleValue(rawRole);
      if (!parsedRole) {
        rowErrors.push(
          `Vai trò "${rawRole}" không hợp lệ (dùng Sinh viên/Học sinh, Giảng viên/Giáo viên hoặc Admin).`
        );
      }

      // 6. Lớp tiếng Anh muốn chọn (chỉ khớp vào lớp có sẵn, không tự tạo lớp mới)
      const classResolution = resolveImportClassTokens(rawClassCell, dbClasses);
      if (!classResolution.ok) {
        rowErrors.push(...classResolution.reasons);
      }

      if (rowErrors.length > 0 || !parsedRole || !classResolution.ok) {
        errors.push({ row: rowNum, reason: rowErrors.join(" | ") });
        continue;
      }

      const resolvedClasses = classResolution.classes;
      const defaultPassword = generateRandomTempPassword(10);
      const passwordHash = await hashPassword(defaultPassword);

      let createdUserId = "";
      const assignedClassLabels: string[] = [];

      try {
        await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              fullName,
              username,
              email: cleanEmail,
              major: cleanMajor,
              passwordHash,
              role: parsedRole,
              status: "ACTIVE",
              registrationSource: "ADMIN_CREATED",
              approvedAt: new Date(),
              approvedById: guard.user.id,
              isDefaultPassword: true,
              mustChangePassword: true,
              mustCompleteProfile: false,
            },
            select: { id: true },
          });
          createdUserId = user.id;

          for (const targetCls of resolvedClasses) {
            await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${targetCls.id} FOR UPDATE`;
            const freshCls = await tx.class.findUnique({
              where: { id: targetCls.id },
              include: {
                _count: {
                  select: VISIBLE_ENROLLMENT_COUNT_SELECT,
                },
              },
            });
            if (!freshCls) {
              throw new Error(
                `CLASS_NOT_FOUND:Lớp ${targetCls.code} không còn tồn tại trên hệ thống.`
              );
            }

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
              await tx.classEnrollment.create({
                data: {
                  classId: freshCls.id,
                  studentId: user.id,
                  batchId: null,
                  expiresAt: null,
                  approvalStatus: "APPROVED",
                  requestSource: "ADMIN_CREATED",
                  requestedAt: new Date(),
                  approvedAt: new Date(),
                  approvedById: guard.user.id,
                },
              });
              assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
            } else if (parsedRole === Role.TEACHER) {
              if (!freshCls.teacherId) {
                await tx.class.update({
                  where: { id: freshCls.id },
                  data: { teacherId: user.id },
                });
                assignedClassLabels.push(
                  `${freshCls.code} — ${freshCls.name} (Phụ trách)`
                );
              } else {
                await tx.classEnrollment.create({
                  data: {
                    classId: freshCls.id,
                    studentId: user.id,
                    approvalStatus: "APPROVED",
                    requestSource: "ADMIN_CREATED",
                    requestedAt: new Date(),
                    approvedAt: new Date(),
                    approvedById: guard.user.id,
                  },
                });
                assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
              }
            } else {
              await tx.classEnrollment.create({
                data: {
                  classId: freshCls.id,
                  studentId: user.id,
                  approvalStatus: "APPROVED",
                  requestSource: "ADMIN_CREATED",
                  requestedAt: new Date(),
                  approvedAt: new Date(),
                  approvedById: guard.user.id,
                },
              });
              assignedClassLabels.push(`${freshCls.code} — ${freshCls.name}`);
            }
          }
        });
      } catch (rowErr) {
        if (rowErr instanceof Error) {
          if (rowErr.message.startsWith("CLASS_CAPACITY:")) {
            errors.push({
              row: rowNum,
              reason: rowErr.message.slice("CLASS_CAPACITY:".length),
            });
            continue;
          }
          if (rowErr.message.startsWith("CLASS_NOT_FOUND:")) {
            errors.push({
              row: rowNum,
              reason: rowErr.message.slice("CLASS_NOT_FOUND:".length),
            });
            continue;
          }
        }
        if (
          rowErr instanceof Prisma.PrismaClientKnownRequestError &&
          rowErr.code === "P2002"
        ) {
          errors.push({
            row: rowNum,
            reason: `MSV "${username}" hoặc Gmail "${cleanEmail || ""}" bị trùng khi lưu dữ liệu.`,
          });
          continue;
        }
        throw rowErr;
      }

      existingUsernameMap.set(username, { username, fullName });
      createdInFileUsernames.set(username, rowNum);
      if (cleanEmail) {
        existingEmailMap.set(cleanEmail, { username, fullName });
        createdInFileEmails.set(cleanEmail, rowNum);
      }

      const resolvedCodesText =
        resolvedClasses.length > 0
          ? resolvedClasses.map((c) => c.code).join(", ")
          : "—";

      createdAccounts.push({
        userId: createdUserId,
        fullName,
        username,
        email: cleanEmail,
        major: cleanMajor,
        defaultPassword,
        classCode: resolvedCodesText,
        classLabels: assignedClassLabels,
        role: parsedRole,
        emailSent: false,
        emailStatus: cleanEmail ? "PENDING" : "NO_EMAIL",
      });
    }

    const emailPayloads: AdminCreatedAccountEmailInput[] = createdAccounts
      .filter((acc): acc is CreatedImportAccount & { email: string } =>
        Boolean(acc.email)
      )
      .map((acc) => ({
        userId: acc.userId,
        email: acc.email,
        fullName: acc.fullName,
        username: acc.username,
        tempPassword: acc.defaultPassword,
        role: acc.role,
        major: acc.major,
        classLabels: acc.classLabels,
      }));

    if (emailPayloads.length > 0) {
      const emailResults = await sendBulkAdminCreatedAccountEmails(emailPayloads);
      for (const acc of createdAccounts) {
        const res = emailResults.get(acc.userId);
        if (res) {
          acc.emailSent = res.delivered;
          acc.emailStatus = res.status;
          acc.emailError = res.error;
        }
      }
    }

    const emailSentCount = createdAccounts.filter((a) => a.emailSent).length;
    const emailFailedCount = createdAccounts.filter(
      (a) => Boolean(a.email) && !a.emailSent
    ).length;
    const noEmailCount = createdAccounts.filter((a) => !a.email).length;

    if (createdAccounts.length > 0) {
      revalidateCacheTagsNow(
        CACHE_TAGS.classes,
        CACHE_TAGS.registerClasses,
        CACHE_TAGS.studentStatusCounts,
        CACHE_TAGS.leaderboard,
        CACHE_TAGS.homePublic
      );
    }

    await recordAccessLog({
      userId: guard.user.id,
      username: guard.user.username,
      action: "ADMIN_IMPORT_USERS",
      detail: `Import hàng loạt: tạo ${createdAccounts.length} tài khoản (gửi Gmail: ${emailSentCount}, gửi lỗi/bỏ qua mail: ${emailFailedCount}, không có Gmail: ${noEmailCount}), lỗi/bỏ qua ${errors.length} dòng`,
      ...extractClientIpInfo(request),
    });

    return NextResponse.json({
      createdCount: createdAccounts.length,
      errorCount: errors.length,
      emailSentCount,
      emailFailedCount,
      noEmailCount,
      createdAccounts: createdAccounts.map((a) => ({
        fullName: a.fullName,
        username: a.username,
        email: a.email,
        major: a.major,
        defaultPassword: a.defaultPassword,
        classCode: a.classCode,
        role: a.role,
        emailSent: a.emailSent,
        emailStatus: a.emailStatus,
      })),
      errors,
    });
  } catch (err) {
    console.error("Import users error:", err);
    return NextResponse.json(
      {
        error:
          "Không thể xử lý file import tài khoản. Vui lòng kiểm tra định dạng file.",
      },
      { status: 500 }
    );
  }
}
