"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Download,
  Edit,
  FilterX,
  FolderArchive,
  Loader2,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/app-settings";
import { AnimatedModal, PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { RouteActionLink } from "./RouteActionLink";
import { useToast } from "./ToastProvider";

export interface TeacherExamRowItem {
  id: string;
  title: string;
  subject: string;
  language?: string;
  coverImageUrl?: string;
  shareCode: string;
  revealMode: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMinutes: number;
  closeAt: string | null;
  deletedAt: string | null;
  scheduledPurgeAt: string | null;
  sourceFileKey: string | null;
  allowedClassCodes: string[];
  questionCount: number;
  sectionCount?: number;
  totalPoints?: number;
  attemptCount: number;
  testAttemptCount?: number;
  hasAudience?: boolean;
  canEdit?: boolean;
  canDelete: boolean;
}

export function TeacherExamsClient(props: {
  exams: TeacherExamRowItem[];
  activeTab: "active" | "trash";
  canUseTrash: boolean;
  activeTotalCount: number;
  trashCount: number;
  closing72hFilter: boolean;
  closing72hCount: number;
  initialLangFilter: string;
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [langFilter, setLangFilter] = useState(props.initialLangFilter);
  const [publishTarget, setPublishTarget] = useState<TeacherExamRowItem | null>(
    null
  );
  const [trashTarget, setTrashTarget] = useState<TeacherExamRowItem | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<TeacherExamRowItem | null>(null);
  const [busyExamId, setBusyExamId] = useState<string | null>(null);

  const isTrashTab = props.activeTab === "trash";

  function buildExamUrl(
    nextPage: number,
    nextLang = langFilter,
    nextFilter = props.closing72hFilter,
    nextTab: "active" | "trash" = props.activeTab
  ) {
    const sp = new URLSearchParams();
    if (nextTab === "trash") {
      sp.set("tab", "trash");
    } else {
      if (nextFilter) sp.set("filter", "closing72h");
      if (nextLang.trim()) sp.set("lang", nextLang.trim());
    }
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    return qs ? `/teacher/exams?${qs}` : "/teacher/exams";
  }

  function navigateExams(
    nextPage: number,
    nextLang = langFilter,
    nextTab: "active" | "trash" = props.activeTab
  ) {
    router.push(buildExamUrl(nextPage, nextLang, props.closing72hFilter, nextTab));
  }

  async function handleConfirmPublishExam() {
    if (!publishTarget || busyExamId) return;
    setBusyExamId(publishTarget.id);
    try {
      const res = await fetch(`/api/teacher/exams/${publishTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể chuyển bài nháp thành bài làm.",
          "err"
        );
        return;
      }
      showToast(
        `Đã xuất bản "${publishTarget.title}" thành bài làm cho học sinh!`,
        "ok"
      );
      setPublishTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xuất bản bài.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleConfirmMoveToTrash() {
    if (!trashTarget || busyExamId) return;
    setBusyExamId(trashTarget.id);
    try {
      const res = await fetch(`/api/teacher/exams/${trashTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể chuyển bài vào thùng rác.", "err");
        return;
      }
      showToast(
        `Đã chuyển "${trashTarget.title}" vào thùng rác (tự xóa vĩnh viễn sau 30 ngày).`,
        "ok"
      );
      setTrashTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa bài.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleRestoreFromTrash(exam: TeacherExamRowItem) {
    if (busyExamId) return;
    setBusyExamId(exam.id);
    try {
      const res = await fetch(`/api/teacher/exams/${exam.id}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể khôi phục bài kiểm tra.", "err");
        return;
      }
      showToast(
        `Đã khôi phục "${exam.title}" về danh sách Bài của tôi.`,
        "ok"
      );
      router.refresh();
    } catch {
      showToast("Lỗi kết nối khi khôi phục bài.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!purgeTarget || busyExamId) return;
    setBusyExamId(purgeTarget.id);
    try {
      const res = await fetch(
        `/api/teacher/exams/${purgeTarget.id}?permanent=true`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể xóa vĩnh viễn bài kiểm tra.", "err");
        return;
      }
      showToast(`Đã xóa vĩnh viễn "${purgeTarget.title}".`, "ok");
      setPurgeTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối khi xóa vĩnh viễn.", "err");
    } finally {
      setBusyExamId(null);
    }
  }

  function renderStatusBadge(status: TeacherExamRowItem["status"]) {
    if (status === "PUBLISHED") {
      return (
        <span className="inline-flex items-center whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] xl:px-2.5 xl:text-xs text-emerald-800">
          Đã xuất bản
        </span>
      );
    }
    if (status === "DRAFT") {
      return (
        <span className="inline-flex items-center whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] xl:px-2.5 xl:text-xs text-amber-800">
          Nháp
        </span>
      );
    }
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-200 px-2 py-0.5 text-[11px] xl:px-2.5 xl:text-xs text-slate-700">
        Đã đóng
      </span>
    );
  }

  return (
    <PageFadeIn className="space-y-4">
      {props.canUseTrash && (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Link
            href="/teacher/exams"
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-xs font-bold transition sm:px-4 ${
              !isTrashTab
                ? "bg-blue-700 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <FolderArchive className="h-3.5 w-3.5 shrink-0" />
            <span>Bài đang dùng ({props.activeTotalCount})</span>
          </Link>
          <Link
            href="/teacher/exams?tab=trash"
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-xs font-bold transition sm:px-4 ${
              isTrashTab
                ? "bg-red-700 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-red-50 hover:text-red-700"
            }`}
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Thùng rác ({props.trashCount})</span>
          </Link>
        </div>
      )}

      {!isTrashTab ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {props.closing72hFilter ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-900">
                  <Clock className="h-3.5 w-3.5" />
                  Đang lọc: Bài sắp đóng trong 72 giờ tới ({props.totalCount})
                </span>
                <span className="text-slate-500">
                  Bấm vào tên bài để mở trang cài đặt / chỉnh sửa hạn đóng bài.
                </span>
              </>
            ) : (
              <span className="text-slate-600 font-medium">
                Hiển thị <strong>{props.totalCount}</strong> bài kiểm tra
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <AnimatedSelect
              ariaLabel="Lọc theo ngôn ngữ"
              size="sm"
              value={langFilter}
              onChange={(v) => {
                setLangFilter(v);
                navigateExams(1, v, "active");
              }}
              className="w-full sm:w-auto sm:min-w-[165px]"
              options={[
                { value: "", label: "Tất cả ngôn ngữ" },
                ...SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: l })),
              ]}
            />

            {props.closing72hFilter ? (
              <Link
                href={langFilter ? `/teacher/exams?lang=${encodeURIComponent(langFilter)}` : "/teacher/exams"}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <FilterX className="h-3.5 w-3.5" />
                Xem tất cả bài
              </Link>
            ) : (
              <Link
                href={
                  langFilter
                    ? `/teacher/exams?filter=closing72h&lang=${encodeURIComponent(langFilter)}`
                    : "/teacher/exams?filter=closing72h"
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
              >
                <Clock className="h-3.5 w-3.5" />
                Sắp đóng 72h ({props.closing72hCount})
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-sm">
          <div>
            <strong>Thùng rác giữ bài trong 30 ngày:</strong> Bài trong thùng rác bị ẩn ngay khỏi học sinh nhưng{" "}
            <strong>điểm số &amp; lượt đã nộp của học sinh vẫn được giữ nguyên</strong> để bạn có thể khôi phục bất kỳ lúc nào. Sau 30 ngày (quét định kỳ lúc 02:00 hằng ngày), bài sẽ tự động xóa vĩnh viễn.
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:p-6 shadow-sm">
        <div className="overflow-x-auto">
          {!isTrashTab ? (
            <table className="w-full min-w-[720px] lg:min-w-0 lg:table-fixed text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="w-[21%] xl:w-[23%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Tên bài</th>
                  <th className="w-[9%] xl:w-[8%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Chế độ</th>
                  <th className="w-[11%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Lớp giao</th>
                  <th className="w-[11%] xl:w-[10%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Câu / Phút</th>
                  <th className="w-[11%] xl:w-[9%] py-2.5 px-1.5 xl:px-2 lg:whitespace-normal xl:whitespace-nowrap">Tổng điểm</th>
                  <th className="w-[7%] xl:w-[6%] py-2.5 px-1.5 xl:px-2 text-center lg:whitespace-normal xl:whitespace-nowrap">Lượt làm</th>
                  <th className="w-[11%] py-2.5 px-1.5 xl:px-2 text-center lg:whitespace-normal xl:whitespace-nowrap">Trạng thái</th>
                  <th className="w-[19%] xl:w-[22%] py-2.5 px-1.5 xl:px-2 text-center whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {props.exams.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      {props.closing72hFilter
                        ? "Không có bài kiểm tra nào sắp đóng trong 72 giờ tới."
                        : "Chưa có bài kiểm tra nào."}
                    </td>
                  </tr>
                ) : (
                  props.exams.map((e, idx) => (
                    <StaggerRow
                      key={e.id}
                      index={idx}
                      className="transition-colors duration-150 hover:bg-blue-50/40"
                    >
                      <td className="py-3 px-1.5 xl:px-2 overflow-hidden">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {e.coverImageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={e.coverImageUrl}
                              alt={`Ảnh bìa: ${e.title}`}
                              loading="lazy"
                              decoding="async"
                              className="hidden h-9 w-16 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover sm:block"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <RouteActionLink
                              href={`/teacher/exams/${e.id}/edit`}
                              title={e.title}
                              label={e.title}
                              pendingLabel="Đang mở bài..."
                              className="inline-flex max-w-full items-center gap-1.5 truncate whitespace-nowrap font-semibold text-slate-900 transition-colors hover:text-blue-700 hover:underline"
                            />
                            <div
                              title={`${e.subject} · Mã: ${e.shareCode}${
                                e.closeAt
                                  ? ` · Đóng: ${new Date(e.closeAt).toLocaleString(
                                      "vi-VN",
                                      { timeZone: "Asia/Ho_Chi_Minh" }
                                    )}`
                                  : ""
                              }`}
                              className="mt-0.5 truncate whitespace-nowrap text-xs text-slate-500"
                            >
                              {e.subject} · Mã:{" "}
                              <code className="font-mono">{e.shareCode}</code>
                              {e.closeAt && (
                                <>
                                  {" "}
                                  · Đóng:{" "}
                                  <span className="font-medium text-amber-700">
                                    {new Date(e.closeAt).toLocaleString("vi-VN", {
                                      timeZone: "Asia/Ho_Chi_Minh",
                                    })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-1.5 xl:px-2 text-xs whitespace-nowrap">
                        {e.revealMode === "PRACTICE_IMMEDIATE"
                          ? "Ôn tập"
                          : "Kiểm tra"}
                      </td>
                      <td
                        className="py-3 px-1.5 xl:px-2 truncate text-xs text-slate-600 overflow-hidden"
                        title={e.allowedClassCodes.join(", ")}
                      >
                        {e.allowedClassCodes.length > 0
                          ? e.allowedClassCodes.join(", ")
                          : "Chưa chọn"}
                      </td>
                      <td className="py-3 px-1.5 xl:px-2 text-xs lg:whitespace-normal xl:whitespace-nowrap">
                        {e.questionCount} câu / {e.durationMinutes}p
                      </td>
                      <td className="py-3 px-1.5 xl:px-2 text-xs font-bold text-blue-700 lg:whitespace-normal xl:whitespace-nowrap">
                        {e.totalPoints ?? 10}đ
                        {e.sectionCount && e.sectionCount > 1 ? (
                          <span className="ml-1 font-normal text-slate-500">
                            ({e.sectionCount} phần)
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-1.5 xl:px-2 text-center text-xs font-semibold whitespace-nowrap">
                        <div>{e.attemptCount}</div>
                        {(e.testAttemptCount ?? 0) > 0 && (
                          <div
                            title={`Có thêm ${e.testAttemptCount} lượt làm từ tài khoản Test (đã tách khỏi số liệu thật)`}
                            className="mt-0.5 inline-block rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                          >
                            +{e.testAttemptCount} test
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-1.5 xl:px-2 text-center text-xs font-semibold whitespace-nowrap">
                        {renderStatusBadge(e.status)}
                      </td>
                      <td className="py-3 px-1.5 xl:px-2 text-center">
                        <div className="flex flex-wrap xl:flex-nowrap items-center justify-center gap-1">
                          {e.status === "DRAFT" && e.canEdit !== false && (
                            <button
                              type="button"
                              onClick={() => setPublishTarget(e)}
                              title="Chuyển bài nháp thành bài làm cho học sinh"
                              data-testid={`publish-draft-exam-${e.shareCode}`}
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2 py-1 text-[11px] xl:px-2 xl:text-xs font-bold text-white transition-all duration-150 hover:bg-emerald-700 active:scale-[0.97]"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Xuất bản</span>
                            </button>
                          )}
                          {e.sourceFileKey && (
                            <a
                              href={`/api/files/${e.id}`}
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 py-1 text-[11px] xl:px-2 xl:text-xs font-medium text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
                              title="Tải lại file tài liệu gốc"
                            >
                              <Download className="h-3.5 w-3.5" />
                              File gốc
                            </a>
                          )}
                          <RouteActionLink
                            href={`/teacher/exams/${e.id}/edit`}
                            icon={<Edit className="h-3.5 w-3.5" />}
                            label="Sửa"
                            pendingLabel="Đang mở..."
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 py-1 text-[11px] xl:px-2 xl:text-xs font-medium text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97]"
                          />
                          <RouteActionLink
                            href={`/teacher/exams/${e.id}/results`}
                            icon={<BarChart3 className="h-3.5 w-3.5" />}
                            label="Kết quả"
                            pendingLabel="Đang mở..."
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-50 px-2 py-1 text-[11px] xl:px-2 xl:text-xs font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97]"
                          />
                          {e.canDelete && (
                            <button
                              type="button"
                              onClick={() => setTrashTarget(e)}
                              title={`Chuyển "${e.title}" vào thùng rác`}
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] xl:px-2 xl:text-xs font-semibold text-red-700 transition-all duration-150 hover:bg-red-100 active:scale-[0.97]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa
                            </button>
                          )}
                        </div>
                      </td>
                    </StaggerRow>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[720px] lg:min-w-0 lg:table-fixed text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="w-[27%] py-2.5 px-1.5 xl:px-2">Tên bài</th>
                  <th className="w-[13%] py-2.5 px-1.5 xl:px-2 text-center">Trạng thái cũ</th>
                  <th className="w-[11%] py-2.5 px-1.5 xl:px-2 text-center">Lượt giữ lại</th>
                  <th className="w-[14%] py-2.5 px-1.5 xl:px-2">Ngày xóa</th>
                  <th className="w-[15%] py-2.5 px-1.5 xl:px-2">Xóa vĩnh viễn vào</th>
                  <th className="w-[20%] py-2.5 px-1.5 xl:px-2 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {props.exams.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Thùng rác trống. Không có bài kiểm tra nào đang chờ xóa.
                    </td>
                  </tr>
                ) : (
                  props.exams.map((e, idx) => {
                    const isBusy = busyExamId === e.id;
                    return (
                      <StaggerRow
                        key={e.id}
                        index={idx}
                        className="transition-colors duration-150 hover:bg-red-50/30"
                      >
                        <td className="py-3 px-1.5 xl:px-2 overflow-hidden" title={e.title}>
                          <div className="truncate font-semibold text-slate-900">
                            {e.title}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-slate-500">
                            {e.subject} · Mã: <code className="font-mono">{e.shareCode}</code>
                            {e.allowedClassCodes.length > 0 && (
                              <span> · Lớp: {e.allowedClassCodes.join(", ")}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-1.5 xl:px-2 text-center text-xs font-semibold">
                          {renderStatusBadge(e.status)}
                        </td>
                        <td className="py-3 px-1.5 xl:px-2 text-center text-xs font-semibold text-slate-700">
                          {e.attemptCount} lượt
                        </td>
                        <td className="py-3 px-1.5 xl:px-2 text-xs text-slate-600">
                          {e.deletedAt
                            ? new Date(e.deletedAt).toLocaleString("vi-VN", {
                                timeZone: "Asia/Ho_Chi_Minh",
                              })
                            : "—"}
                        </td>
                        <td className="py-3 px-1.5 xl:px-2 text-xs font-medium text-red-700">
                          {e.scheduledPurgeAt
                            ? new Date(e.scheduledPurgeAt).toLocaleDateString(
                                "vi-VN",
                                { timeZone: "Asia/Ho_Chi_Minh" }
                              )
                            : "—"}
                        </td>
                        <td className="py-3 px-1.5 xl:px-2 text-center">
                          <div className="flex flex-wrap xl:flex-nowrap items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRestoreFromTrash(e)}
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              Khôi phục
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPurgeTarget(e)}
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa vĩnh viễn
                            </button>
                          </div>
                        </td>
                      </StaggerRow>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        <PaginationBar
          page={props.page}
          totalPages={props.totalPages}
          totalItems={props.totalCount}
          pageSize={props.pageSize}
          itemLabel={isTrashTab ? "bài trong thùng rác" : "bài kiểm tra"}
          onPageChange={(nextPage) => navigateExams(nextPage, langFilter, props.activeTab)}
        />
      </div>

      {/* Hộp xác nhận chuyển bài nháp thành bài làm */}
      <AnimatedModal
        open={Boolean(publishTarget)}
        onClose={() => !busyExamId && setPublishTarget(null)}
        maxWidthClass="max-w-md"
      >
        {publishTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Send className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Xuất bản bài nháp thành bài làm?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bài{" "}
                  <strong className="text-slate-900">
                    &quot;{publishTarget.title}&quot;
                  </strong>{" "}
                  ({publishTarget.questionCount} câu) sẽ chuyển sang trạng thái{" "}
                  <strong>Đã xuất bản</strong> để học sinh trong lớp làm bài ngay.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>
                • Lớp được giao:{" "}
                <strong>
                  {publishTarget.allowedClassCodes.length > 0
                    ? publishTarget.allowedClassCodes.join(", ")
                    : "Chưa gán lớp"}
                </strong>
              </div>
              {publishTarget.hasAudience === false && (
                <div className="font-semibold text-amber-800">
                  • Lưu ý: Bài này chưa gán lớp hoặc sinh viên nào. Hãy bấm &quot;Sửa&quot; để chọn lớp trước nếu cần.
                </div>
              )}
              <div>
                • Sau khi xuất bản, bạn vẫn có thể chỉnh sửa thông tin cơ bản hoặc đóng bài bất kỳ lúc nào.
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={() => setPublishTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={handleConfirmPublishExam}
                data-testid="confirm-publish-draft-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busyExamId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Chuyển thành bài làm</span>
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      {/* Hộp xác nhận chuyển vào thùng rác 30 ngày */}
      <AnimatedModal
        open={Boolean(trashTarget)}
        onClose={() => !busyExamId && setTrashTarget(null)}
        maxWidthClass="max-w-md"
      >
        {trashTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Chuyển bài kiểm tra vào thùng rác?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bài{" "}
                  <strong className="text-slate-900">
                    &quot;{trashTarget.title}&quot;
                  </strong>{" "}
                  sẽ được chuyển vào <strong>Thùng rác</strong> và giữ trong{" "}
                  <strong>30 ngày</strong> trước khi tự động xóa vĩnh viễn.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>• Học sinh sẽ không còn nhìn thấy hay làm tiếp bài này ngay lập tức.</div>
              <div>
                • Toàn bộ{" "}
                <strong>{trashTarget.attemptCount} lượt làm &amp; điểm số đã nộp</strong>{" "}
                vẫn được bảo toàn cho tới khi bài bị xóa vĩnh viễn.
              </div>
              <div>• Bạn có thể khôi phục nguyên trạng bất cứ lúc nào trong 30 ngày.</div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={() => setTrashTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={handleConfirmMoveToTrash}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {busyExamId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Chuyển vào thùng rác
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      {/* Hộp xác nhận xóa vĩnh viễn khỏi thùng rác */}
      <AnimatedModal
        open={Boolean(purgeTarget)}
        onClose={() => !busyExamId && setPurgeTarget(null)}
        maxWidthClass="max-w-md"
      >
        {purgeTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Xóa vĩnh viễn bài kiểm tra?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Hành động này sẽ xóa hoàn toàn{" "}
                  <strong className="text-slate-900">
                    &quot;{purgeTarget.title}&quot;
                  </strong>
                  , câu hỏi và{" "}
                  <strong>{purgeTarget.attemptCount} lượt làm bài liên quan</strong>{" "}
                  khỏi hệ thống. <strong>Không thể khôi phục lại!</strong>
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={() => setPurgeTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyExamId)}
                onClick={handleConfirmPermanentDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {busyExamId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Xác nhận xóa vĩnh viễn
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>
    </PageFadeIn>
  );
}
