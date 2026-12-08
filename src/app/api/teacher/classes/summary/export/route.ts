import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { guardApi } from "@/lib/auth/api-guard";
import { buildTeacherClassSummary } from "@/lib/class-summary";
import { sanitizeExcelRecord } from "@/lib/excel-safe";
import {
  burstRateLimitResponse,
  consumeDistributedRateLimit,
} from "@/lib/rate-limit";

export async function GET(request: Request) {
  const guard = await guardApi(["TEACHER", "ADMIN"]);
  if (!guard.ok) return guard.response;

  const burst = await consumeDistributedRateLimit({
    key: `export_summary:${guard.user.id}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!burst.allowed) {
    return burstRateLimitResponse(
      "Bạn xuất báo cáo Excel quá nhanh. Vui lòng thử lại sau ít giây.",
      burst.retryAfterSeconds
    );
  }

  const { searchParams } = new URL(request.url);
  const classId = searchParams.get("classId")?.trim() || undefined;
  const periodRaw = searchParams.get("period");
  const period =
    periodRaw === "week" ? "week" : periodRaw === "all" ? "all" : "month";

  const summary = await buildTeacherClassSummary({ classId, period });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Tổng hợp lớp");

  ws.columns = [
    { header: "Hạng", key: "rank", width: 8 },
    { header: "MSSV", key: "username", width: 14 },
    { header: "Họ và tên", key: "fullName", width: 26 },
    { header: "Lớp", key: "classes", width: 18 },
    { header: "Bài đã làm", key: "done", width: 14 },
    { header: "Lượt làm", key: "attempts", width: 11 },
    { header: "Tỷ lệ đúng (%)", key: "accuracy", width: 15 },
    { header: "Điểm TB", key: "avg", width: 10 },
    { header: "Chuỗi (ngày)", key: "streak", width: 14 },
    { header: "Ôn tập", key: "practice", width: 10 },
    { header: "Kiểm tra", key: "exam", width: 10 },
    { header: "Ôn thẻ", key: "review", width: 10 },
    { header: "Đúng hạn", key: "onTime", width: 10 },
    { header: "Báo lỗi", key: "bug", width: 10 },
    { header: "Tổng Điểm Chăm", key: "total", width: 16 },
  ];

  ws.getRow(1).font = { bold: true };

  for (const s of summary.students) {
    ws.addRow(
      sanitizeExcelRecord({
        rank: s.rank,
        username: s.username,
        fullName: s.fullName,
        classes: s.classes.join(", ") || "—",
        done:
          s.assignedExamsCount > 0
            ? `${s.completedExamsCount}/${s.assignedExamsCount}`
            : s.completedExamsCount > 0
            ? `${s.completedExamsCount} bài đã làm`
            : "Chưa giao bài",
        attempts: s.submittedAttemptsCount,
        accuracy: s.submittedAttemptsCount > 0 ? `${s.accuracyPercent}%` : "—",
        avg: s.examAvgScore !== null ? s.examAvgScore : "—",
        streak: s.currentStreak,
        practice: s.breakdown.practice,
        exam: s.breakdown.exam,
        review: s.breakdown.review,
        onTime: s.breakdown.onTime,
        bug: s.breakdown.bug,
        total: s.breakdown.total,
      })
    );
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="tong-hop-lop-${period}.xlsx"`,
    },
  });
}
