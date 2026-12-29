"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, Edit, Loader2, RotateCcw, Search, Send, UserPlus, X } from "lucide-react";
import { AnimatedModal } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { RouteActionLink } from "./RouteActionLink";
import { useToast } from "./ToastProvider";

interface CollabItem {
  id: string;
  teacherId: string;
  canEdit: boolean;
  teacher: { id: string; fullName: string; username: string };
}

interface AdminExamRow {
  id: string;
  title: string;
  subject: string;
  shareCode: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  creator: { id: string; fullName: string; username: string };
  allowedClasses: Array<{ class: { code: string } }>;
  collaborators: CollabItem[];
  _count: { questions: number; attempts: number };
  testAttemptCount?: number;
  hasAudience?: boolean;
}

interface TeacherOption {
  id: string;
  fullName: string;
  username: string;
}

interface ClassOption {
  id: string;
  code: string;
  name: string;
}

const UNASSIGNED_CLASS_FILTER = "__unassigned__";

function renderExamStatusBadge(status: AdminExamRow["status"]) {
  if (status === "PUBLISHED") {
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        Đã xuất bản
      </span>
    );
  }
  if (status === "DRAFT") {
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
        Nháp
      </span>
    );
  }
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
      Đã đóng
    </span>
  );
}

export function AdminExamsClient(props: {
  initialExams: AdminExamRow[];
  teachers: TeacherOption[];
  classes: ClassOption[];
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
  initialSearch?: string;
  initialStatus?: string;
  initialClassId?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [exams, setExams] = useState<AdminExamRow[]>(props.initialExams);
  const [searchInput, setSearchInput] = useState(props.initialSearch || "");
  const [statusInput, setStatusInput] = useState(props.initialStatus || "");
  const [classInput, setClassInput] = useState(props.initialClassId || "");
  const [activeExam, setActiveExam] = useState<AdminExamRow | null>(null);
  const [publishTarget, setPublishTarget] = useState<AdminExamRow | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function openShareModal(exam: AdminExamRow) {
    setActiveExam(exam);
    const available = props.teachers.filter(
      (t) =>
        t.id !== exam.creator.id &&
        !exam.collaborators.some((c) => c.teacherId === t.id)
    );
    setSelectedTeacherId(available[0]?.id || "");
    setCanEdit(false);
    setError("");
  }

  async function handleAddCollaborator(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExam || !selectedTeacherId) return;
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/exams/${activeExam.id}/collaborators`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId: selectedTeacherId, canEdit }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể chia sẻ quyền.");
        return;
      }

      const updateExam = (ex: AdminExamRow): AdminExamRow => ({
        ...ex,
        collaborators: [
          ...ex.collaborators.filter((c) => c.teacherId !== selectedTeacherId),
          data.collaborator,
        ],
      });

      setExams((prev) =>
        prev.map((ex) => (ex.id === activeExam.id ? updateExam(ex) : ex))
      );
      setActiveExam((prev) => (prev ? updateExam(prev) : null));
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmPublishDraft() {
    if (!publishTarget || publishing) return;
    setPublishing(true);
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
      setExams((prev) =>
        prev.map((ex) =>
          ex.id === publishTarget.id ? { ...ex, status: "PUBLISHED" } : ex
        )
      );
      showToast(
        `Đã xuất bản "${publishTarget.title}" thành bài làm cho sinh viên!`,
        "ok"
      );
      setPublishTarget(null);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xuất bản bài.", "err");
    } finally {
      setPublishing(false);
    }
  }

  async function handleRemoveCollaborator(examId: string, teacherId: string) {
    const res = await fetch(
      `/api/admin/exams/${examId}/collaborators?teacherId=${encodeURIComponent(
        teacherId
      )}`,
      { method: "DELETE" }
    );
    if (!res.ok) return;

    const strip = (ex: AdminExamRow): AdminExamRow => ({
      ...ex,
      collaborators: ex.collaborators.filter((c) => c.teacherId !== teacherId),
    });

    setExams((prev) => prev.map((ex) => (ex.id === examId ? strip(ex) : ex)));
    setActiveExam((prev) => (prev && prev.id === examId ? strip(prev) : prev));
  }

  function buildExamsUrl(
    nextPage: number,
    q: string,
    status: string,
    classId: string
  ) {
    const sp = new URLSearchParams();
    const trimmedQ = q.trim();
    const trimmedStatus = status.trim();
    const trimmedClassId = classId.trim();
    if (trimmedQ) sp.set("q", trimmedQ);
    if (trimmedStatus) sp.set("status", trimmedStatus);
    if (trimmedClassId) sp.set("classId", trimmedClassId);
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    return qs ? `/admin/exams?${qs}` : "/admin/exams";
  }

  function applyExamFilters(
    nextQ: string,
    nextStatus: string,
    nextClassId: string
  ) {
    router.push(buildExamsUrl(1, nextQ, nextStatus, nextClassId));
  }

  const hasActiveFilter = Boolean(
    (props.initialSearch || "").trim() ||
      (props.initialStatus || "").trim() ||
      (props.initialClassId || "").trim()
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyExamFilters(searchInput, statusInput, classInput);
        }}
        className="flex flex-wrap items-center gap-2.5"
      >
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm tên bài, môn, mã chia sẻ hoặc tên giảng viên..."
            aria-label="Tìm kiếm bài kiểm tra"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600"
          />
        </div>
        <AnimatedSelect
          ariaLabel="Lọc theo lớp học phần"
          size="md"
          value={classInput}
          onChange={(nextClassId) => {
            setClassInput(nextClassId);
            applyExamFilters(searchInput, statusInput, nextClassId);
          }}
          className="w-full sm:w-auto sm:min-w-[205px]"
          options={[
            { value: "", label: "Tất cả lớp" },
            { value: UNASSIGNED_CLASS_FILTER, label: "Chưa gán lớp" },
            ...props.classes.map((c) => ({
              value: c.id,
              label: `${c.code} — ${c.name}`,
            })),
          ]}
        />
        <AnimatedSelect
          ariaLabel="Lọc theo trạng thái bài kiểm tra"
          size="md"
          value={statusInput}
          onChange={(nextStatus) => {
            setStatusInput(nextStatus);
            applyExamFilters(searchInput, nextStatus, classInput);
          }}
          className="w-full sm:w-auto sm:min-w-[170px]"
          options={[
            { value: "", label: "Tất cả trạng thái" },
            { value: "PUBLISHED", label: "Đã xuất bản" },
            { value: "DRAFT", label: "Nháp" },
            { value: "CLOSED", label: "Đã đóng" },
          ]}
        />
        <button
          type="submit"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Tìm</span>
        </button>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              setStatusInput("");
              setClassInput("");
              router.push("/admin/exams");
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Xóa lọc</span>
          </button>
        )}
      </form>

      <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2.5 px-3 text-left whitespace-nowrap">Tên bài</th>
              <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Giảng viên tạo</th>
              <th className="py-2.5 px-2.5 text-center whitespace-nowrap">GV được chia sẻ</th>
              <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Lớp áp dụng</th>
              <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Câu / Lượt</th>
              <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Trạng thái</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {exams.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  {hasActiveFilter
                    ? "Không có bài kiểm tra nào khớp bộ lọc."
                    : "Chưa có bài kiểm tra nào trong hệ thống."}
                </td>
              </tr>
            ) : (
              exams.map((e) => (
                <tr key={e.id} className="align-middle transition-colors hover:bg-slate-50/80">
                  <td
                    className="py-3 px-3 text-left min-w-[240px] max-w-[340px]"
                    title={`${e.title} (${e.subject} · Mã: ${e.shareCode})`}
                  >
                    <div className="line-clamp-2 break-words font-semibold leading-snug text-slate-900">
                      {e.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-normal text-slate-500">
                      <span className="max-w-[180px] truncate">{e.subject}</span>
                      <span>·</span>
                      <span className="font-mono text-slate-600">{e.shareCode}</span>
                    </div>
                  </td>
                  <td
                    className="py-3 px-2.5 text-left text-xs text-slate-700 whitespace-nowrap"
                    title={`${e.creator.fullName} (${e.creator.username})`}
                  >
                    <div className="font-medium text-slate-800">
                      {e.creator.fullName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {e.creator.username}
                    </div>
                  </td>
                  <td className="py-3 px-2.5 text-center text-xs text-slate-600 max-w-[180px]">
                    {e.collaborators.length > 0 ? (
                      <div className="flex flex-wrap justify-center gap-1">
                        {e.collaborators.map((c) => (
                          <span
                            key={c.id}
                            className="whitespace-nowrap rounded-full border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                            title={`${c.teacher.fullName} (${c.teacher.username}) — ${c.canEdit ? "Sửa" : "Xem"}`}
                          >
                            {c.teacher.username} ({c.canEdit ? "Sửa" : "Xem"})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td
                    className="py-3 px-2.5 text-center text-xs text-slate-600 max-w-[180px]"
                    title={
                      e.allowedClasses.length > 0
                        ? e.allowedClasses.map((c) => c.class.code).join(", ")
                        : e.hasAudience
                        ? "Áp dụng theo sinh viên được chọn"
                        : "Chưa gán lớp hoặc sinh viên"
                    }
                  >
                    {e.allowedClasses.length > 0 ? (
                      <div className="flex flex-wrap justify-center gap-1">
                        {e.allowedClasses.slice(0, 3).map((c) => (
                          <span
                            key={c.class.code}
                            className="rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {c.class.code}
                          </span>
                        ))}
                        {e.allowedClasses.length > 3 && (
                          <span className="rounded-md border border-slate-200/80 bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            +{e.allowedClasses.length - 3}
                          </span>
                        )}
                      </div>
                    ) : e.hasAudience ? (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        Theo SV
                      </span>
                    ) : (
                      <span className="text-slate-400">Chưa gán</span>
                    )}
                  </td>
                  <td className="py-3 px-2.5 text-center text-xs whitespace-nowrap tabular-nums text-slate-600">
                    <div>
                      <span className="font-semibold text-slate-900">{e._count.questions}</span> câu ·{" "}
                      <span className="font-semibold text-slate-900">{e._count.attempts}</span> lượt
                    </div>
                    {(e.testAttemptCount ?? 0) > 0 && (
                      <div
                        title={`Có thêm ${e.testAttemptCount} lượt làm từ tài khoản Test (đã tách khỏi số liệu thật)`}
                        className="mt-0.5 inline-block rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                      >
                        +{e.testAttemptCount} test
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-2.5 text-center whitespace-nowrap">
                    {renderExamStatusBadge(e.status)}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                      {e.status === "DRAFT" && (
                        <button
                          type="button"
                          onClick={() => setPublishTarget(e)}
                          title="Chuyển bài nháp thành bài làm cho sinh viên"
                          data-testid={`admin-publish-draft-${e.shareCode}`}
                          className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <Send className="h-3 w-3 shrink-0" />
                          <span>Xuất bản</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openShareModal(e)}
                        title="Chia sẻ quyền xem/sửa cho giảng viên khác"
                        className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <UserPlus className="h-3 w-3 shrink-0" />
                        <span>Chia sẻ</span>
                      </button>
                      <RouteActionLink
                        href={`/teacher/exams/${e.id}/edit`}
                        icon={<Edit className="h-3 w-3 shrink-0" />}
                        label={<span>Sửa</span>}
                        pendingLabel="Đang mở..."
                        className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      />
                      <RouteActionLink
                        href={`/teacher/exams/${e.id}/results`}
                        icon={<BarChart3 className="h-3 w-3 shrink-0" />}
                        label={<span>Kết quả</span>}
                        pendingLabel="Đang mở..."
                        className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      />
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-2.5">
        {exams.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-sm text-slate-500">
            {hasActiveFilter
              ? "Không có bài kiểm tra nào khớp bộ lọc."
              : "Chưa có bài kiểm tra nào trong hệ thống."}
          </div>
        ) : (
          exams.map((e) => (
            <div
              key={e.id}
              className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold leading-snug text-slate-900">
                    {e.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                    <span className="truncate max-w-full">{e.subject}</span>
                    <span>·</span>
                    <span className="font-mono text-slate-600">{e.shareCode}</span>
                  </div>
                </div>
                <div className="shrink-0">{renderExamStatusBadge(e.status)}</div>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-slate-50/80 p-2.5 text-xs">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    GV tạo
                  </div>
                  <div className="truncate font-medium text-slate-800">
                    {e.creator.fullName}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-500">
                    {e.creator.username}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Câu / Lượt
                  </div>
                  <div className="tabular-nums text-slate-700">
                    <span className="font-semibold text-slate-900">{e._count.questions}</span> câu ·{" "}
                    <span className="font-semibold text-slate-900">{e._count.attempts}</span> lượt
                  </div>
                  {(e.testAttemptCount ?? 0) > 0 && (
                    <span className="mt-0.5 inline-block rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      +{e.testAttemptCount} test
                    </span>
                  )}
                </div>
                <div className="col-span-2 min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                    Lớp áp dụng
                  </div>
                  {e.allowedClasses.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {e.allowedClasses.slice(0, 4).map((c) => (
                        <span
                          key={c.class.code}
                          className="rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {c.class.code}
                        </span>
                      ))}
                      {e.allowedClasses.length > 4 && (
                        <span className="rounded-md border border-slate-200/80 bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          +{e.allowedClasses.length - 4}
                        </span>
                      )}
                    </div>
                  ) : e.hasAudience ? (
                    <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      Theo SV
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">Chưa gán</span>
                  )}
                </div>
                {e.collaborators.length > 0 && (
                  <div className="col-span-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                      GV được chia sẻ
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {e.collaborators.map((c) => (
                        <span
                          key={c.id}
                          className="rounded-full border border-slate-200/80 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {c.teacher.username} ({c.canEdit ? "Sửa" : "Xem"})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                {e.status === "DRAFT" && (
                  <button
                    type="button"
                    onClick={() => setPublishTarget(e)}
                    title="Chuyển bài nháp thành bài làm cho sinh viên"
                    data-testid={`admin-publish-draft-mobile-${e.shareCode}`}
                    className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    <Send className="h-3 w-3 shrink-0" />
                    <span>Xuất bản</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openShareModal(e)}
                  title="Chia sẻ quyền xem/sửa cho giảng viên khác"
                  className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <UserPlus className="h-3 w-3 shrink-0" />
                  <span>Chia sẻ</span>
                </button>
                <RouteActionLink
                  href={`/teacher/exams/${e.id}/edit`}
                  icon={<Edit className="h-3 w-3 shrink-0" />}
                  label={<span>Sửa</span>}
                  pendingLabel="Đang mở..."
                  className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                />
                <RouteActionLink
                  href={`/teacher/exams/${e.id}/results`}
                  icon={<BarChart3 className="h-3 w-3 shrink-0" />}
                  label={<span>Kết quả</span>}
                  pendingLabel="Đang mở..."
                  className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                />
              </div>
            </div>
          ))
        )}
      </div>

      <PaginationBar
        page={props.page}
        totalPages={props.totalPages}
        totalItems={props.totalCount}
        pageSize={props.pageSize}
        itemLabel="bài kiểm tra"
        onPageChange={(nextPage) =>
          router.push(
            buildExamsUrl(
              nextPage,
              props.initialSearch || "",
              props.initialStatus || "",
              props.initialClassId || ""
            )
          )
        }
      />

      <AnimatedModal
        open={Boolean(activeExam)}
        onClose={() => setActiveExam(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-6 space-y-4"
      >
        {activeExam && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Cấp quyền giảng viên khác xem/sửa bài
              </h3>
              <button
                type="button"
                onClick={() => setActiveExam(null)}
                aria-label="Đóng hộp thoại chia sẻ quyền"
                className="shrink-0 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Bài: <strong>{activeExam.title}</strong> · GV tạo:{" "}
              {activeExam.creator.fullName}
            </p>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleAddCollaborator} className="space-y-3">
              <AnimatedSelect
                ariaLabel="Chọn giảng viên để cấp quyền"
                size="sm"
                value={selectedTeacherId}
                onChange={setSelectedTeacherId}
                options={[
                  { value: "", label: "-- Chọn giảng viên để cấp quyền --" },
                  ...props.teachers
                    .filter((t) => t.id !== activeExam.creator.id)
                    .map((t) => ({
                      value: t.id,
                      label: `${t.fullName} (${t.username})`,
                    })),
                ]}
              />

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={canEdit}
                  onChange={(e) => setCanEdit(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Cho phép chỉnh sửa bài (nếu bỏ chọn = chỉ xem kết quả)</span>
              </label>

              <button
                type="submit"
                disabled={saving || !selectedTeacherId}
                className="w-full rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {saving ? "Đang lưu..." : "Cấp quyền giảng viên"}
              </button>
            </form>

            {activeExam.collaborators.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Giảng viên đang được cấp quyền:
                </div>
                <div className="space-y-1.5">
                  {activeExam.collaborators.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="min-w-0">
                        <strong>{c.teacher.fullName}</strong> ({c.teacher.username}) —{" "}
                        {c.canEdit ? "Xem & Sửa" : "Chỉ xem kết quả"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveCollaborator(activeExam.id, c.teacherId)
                        }
                        className="shrink-0 whitespace-nowrap text-red-600 hover:underline font-medium"
                      >
                        Thu hồi
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(publishTarget)}
        onClose={() => !publishing && setPublishTarget(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-6 space-y-4"
      >
        {publishTarget && (
          <>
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
                  ({publishTarget._count.questions} câu) sẽ chuyển từ{" "}
                  <strong>Nháp</strong> sang <strong>Đã xuất bản</strong> để sinh viên làm bài ngay.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>
                • Lớp áp dụng:{" "}
                <strong>
                  {publishTarget.allowedClasses.length > 0
                    ? publishTarget.allowedClasses.map((c) => c.class.code).join(", ")
                    : "Chưa gán lớp"}
                </strong>
              </div>
              {publishTarget.hasAudience === false && (
                <div className="font-semibold text-amber-800">
                  • Lưu ý: Bài chưa gán lớp/sinh viên — hãy bấm &quot;Sửa&quot; để chọn lớp trước nếu cần.
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={publishing}
                onClick={() => setPublishTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handleConfirmPublishDraft()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {publishing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Chuyển thành bài làm</span>
              </button>
            </div>
          </>
        )}
      </AnimatedModal>
    </div>
  );
}
