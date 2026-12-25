import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db/prisma";
import { guardApi } from "@/lib/auth/api-guard";
import { canTeacherManageLearningResource } from "@/lib/learning-resources/access";
import { formatWatchDuration } from "@/lib/learning-resources/types";
import { sanitizeExcelCell } from "@/lib/excel-safe";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const access = await canTeacherManageLearningResource({
    userId: guard.user.id,
    role: guard.user.role,
    resourceId: id,
  });
  if (!access.allowed || !access.resource) {
    return NextResponse.json(
      { error: "Bạn không có quyền xuất thống kê tài liệu này." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const filter = searchParams.get("filter") === "all" ? "all" : "unviewed";

  const [resource, enrollments, views] = await Promise.all([
    prisma.learningResource.findUnique({
      where: { id },
      select: {
        title: true,
        kind: true,
        renderedItemCount: true,
        class: { select: { code: true, name: true } },
      },
    }),
    prisma.classEnrollment.findMany({
      where: {
        classId: access.resource.classId,
        approvalStatus: "APPROVED",
        student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
      },
      orderBy: { student: { username: "asc" } },
      select: {
        studentOrder: true,
        student: { select: { id: true, username: true, fullName: true } },
      },
    }),
    prisma.learningResourceView.findMany({
      where: {
        resourceId: id,
        student: { isTestAccount: false, status: "ACTIVE" },
      },
      select: {
        studentId: true,
        viewCount: true,
        totalDurationSeconds: true,
        lastItemIndex: true,
        lastItemLabel: true,
        maxItemReached: true,
        lastViewedAt: true,
      },
    }),
  ]);

  if (!resource) {
    return NextResponse.json({ error: "Không tìm thấy tài liệu." }, { status: 404 });
  }

  const viewMap = new Map(views.map((v) => [v.studentId, v]));
  const unit = resource.kind === "PPTX_LECTURE" ? "Slide" : "Sheet";

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(
    filter === "unviewed" ? "Chưa xem" : "Thống kê đầy đủ"
  );

  ws.columns =
    filter === "unviewed"
      ? [
          { header: "STT", key: "stt", width: 8 },
          { header: "MSV", key: "username", width: 18 },
          { header: "Họ tên", key: "fullName", width: 28 },
          { header: "Lớp", key: "classCode", width: 14 },
          { header: "Trạng thái", key: "status", width: 16 },
        ]
      : [
          { header: "STT", key: "stt", width: 8 },
          { header: "MSV", key: "username", width: 18 },
          { header: "Họ tên", key: "fullName", width: 28 },
          { header: "Lớp", key: "classCode", width: 14 },
          { header: "Trạng thái", key: "status", width: 14 },
          { header: "Số lần xem", key: "viewCount", width: 14 },
          { header: "Tổng thời gian xem", key: "duration", width: 20 },
          { header: `Đã xem đến (${unit})`, key: "progress", width: 24 },
          { header: "Lần xem gần nhất", key: "lastViewed", width: 22 },
        ];

  ws.getRow(1).font = { bold: true };

  let stt = 0;
  for (const enr of enrollments) {
    const v = viewMap.get(enr.student.id);
    const viewed = Boolean(v && v.viewCount > 0);
    if (filter === "unviewed" && viewed) continue;
    stt += 1;

    if (filter === "unviewed") {
      ws.addRow({
        stt,
        username: sanitizeExcelCell(enr.student.username),
        fullName: sanitizeExcelCell(enr.student.fullName),
        classCode: sanitizeExcelCell(resource.class.code),
        status: "Chưa xem",
      });
    } else {
      const progressText = viewed
        ? v?.lastItemLabel ||
          `${unit} ${(v?.maxItemReached ?? 0) + 1}/${resource.renderedItemCount}`
        : "—";
      ws.addRow({
        stt,
        username: sanitizeExcelCell(enr.student.username),
        fullName: sanitizeExcelCell(enr.student.fullName),
        classCode: sanitizeExcelCell(resource.class.code),
        status: viewed ? "Đã xem" : "Chưa xem",
        viewCount: v?.viewCount ?? 0,
        duration: viewed ? formatWatchDuration(v?.totalDurationSeconds) : "0 giây",
        progress: sanitizeExcelCell(progressText),
        lastViewed: v?.lastViewedAt
          ? new Date(v.lastViewedAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })
          : "—",
      });
    }
  }

  const outBuf = Buffer.from(await wb.xlsx.writeBuffer());
  const safeSlug = resource.title
    .replace(/[^a-zA-Z0-9\u00C0-\u024F\u1EA0-\u1EF9_-]+/g, "_")
    .slice(0, 40);
  const fileName =
    filter === "unviewed"
      ? `chua-xem-${resource.class.code}-${safeSlug}.xlsx`
      : `thong-ke-${resource.class.code}-${safeSlug}.xlsx`;

  return new NextResponse(new Uint8Array(outBuf), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
        fileName
      )}`,
    },
  });
}
