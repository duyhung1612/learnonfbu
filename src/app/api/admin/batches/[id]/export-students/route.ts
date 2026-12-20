import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { sanitizeExcelRow } from "@/lib/excel-safe";
import { formatVietnamDateTime } from "@/lib/vn-time";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id: batchId } = await context.params;
  const batch = await prisma.saleBatch.findUnique({
    where: { id: batchId },
    select: { id: true, code: true, name: true, endsAt: true },
  });
  if (!batch) {
    return NextResponse.json({ error: "Không tìm thấy đợt bán." }, { status: 404 });
  }

  const enrollments = await prisma.classEnrollment.findMany({
    where: {
      batchId,
      student: { role: "STUDENT", isTestAccount: false },
    },
    include: {
      class: { select: { code: true, name: true } },
      student: {
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          status: true,
          createdAt: true,
        },
      },
    },
    orderBy: [{ student: { username: "asc" } }],
  });

  const studentIds = Array.from(new Set(enrollments.map((e) => e.student.id)));
  const scoreStats =
    studentIds.length > 0
      ? await prisma.attempt.groupBy({
          by: ["studentId"],
          where: {
            studentId: { in: studentIds },
            deletedAt: null,
            status: { not: "IN_PROGRESS" },
            score: { not: null },
          },
          _count: { score: true },
          _avg: { score: true },
        })
      : [];
  const statsByStudentId = new Map(
    scoreStats.map((r) => [
      r.studentId,
      {
        count: r._count.score,
        avg:
          typeof r._avg.score === "number" && Number.isFinite(r._avg.score)
            ? Math.round(r._avg.score * 100) / 100
            : "",
      },
    ])
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Learn on FBU";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`SinhVien_${batch.code}`.slice(0, 31));
  sheet.addRow(
    sanitizeExcelRow([
      "STT",
      "MSSV / Tên đăng nhập",
      "Họ và tên",
      "Email",
      "Trạng thái TK",
      "Lớp / Học phần",
      "Số bài đã nộp",
      "Điểm trung bình",
      "Hết hạn gói",
    ])
  );
  sheet.getRow(1).font = { bold: true };

  enrollments.forEach((enr, index) => {
    const stat = statsByStudentId.get(enr.student.id);
    const submittedCount = stat?.count ?? 0;
    const avg = stat?.avg ?? "";

    sheet.addRow(
      sanitizeExcelRow([
        index + 1,
        enr.student.username,
        enr.student.fullName,
        enr.student.email || "",
        enr.student.status,
        `${enr.class.code} - ${enr.class.name}`,
        submittedCount,
        avg,
        formatVietnamDateTime(enr.expiresAt ?? batch.endsAt),
      ])
    );
  });

  sheet.columns.forEach((col) => {
    col.width = 22;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const safeName = batch.code.replace(/[^A-Za-z0-9_-]/g, "_");

  recordAccessLogAsync({
    userId: guard.user.id,
    username: guard.user.username,
    action: "ADMIN_EXPORT_BATCH_STUDENTS",
    detail: `Xuất Excel danh sách ${enrollments.length} sinh viên đợt ${batch.code}`,
    ...extractClientIpInfo(request),
  });

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="danh-sach-sv-${safeName}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
