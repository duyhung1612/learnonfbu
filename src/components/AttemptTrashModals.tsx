"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, RotateCcw, Trash2 } from "lucide-react";
import {
  maskDisplayName,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AnimatedModal } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";

export interface AttemptTrashInfo {
  id: string;
  studentName: string;
  studentUsername: string;
  examTitle: string;
  attemptNumber: number;
  score: number | null;
  essayGradingStatus?: string | null;
  status: string;
  submittedAt: string | null;
  deletedAt?: string | null;
  deletedByName?: string | null;
}

export function formatAttemptScoreLabel(target: AttemptTrashInfo): string {
  if (
    target.essayGradingStatus &&
    target.essayGradingStatus !== "TEACHER_FINALIZED"
  ) {
    return "Chờ chốt Tự luận";
  }
  if (target.score !== null && target.score !== undefined) {
    return `${target.score}/10`;
  }
  if (target.status === "IN_PROGRESS") {
    return "Chưa có điểm (đang làm)";
  }
  return "—";
}

export function formatAttemptSubmittedTime(
  submittedAt: string | null,
  status: string
): string {
  if (!submittedAt) {
    return status === "IN_PROGRESS" ? "Chưa nộp (đang làm)" : "—";
  }
  return new Date(submittedAt).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

function AttemptSummaryBox({
  target,
  maskPii = false,
}: {
  target: AttemptTrashInfo;
  maskPii?: boolean;
}) {
  const displayName = maskPii
    ? maskDisplayName(target.studentName)
    : target.studentName;
  const displayUsername = maskPii
    ? maskStudentCode(target.studentUsername)
    : target.studentUsername;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-slate-500 font-medium">Sinh viên:</span>
        <span className="font-bold text-slate-900 text-right">
          {displayName} ({displayUsername})
        </span>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-slate-500 font-medium">Tên bài:</span>
        <span className="font-bold text-slate-900 text-right">
          {target.examTitle} (Lần {target.attemptNumber})
        </span>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-slate-500 font-medium">Điểm:</span>
        <span className="font-bold text-blue-700 text-right">
          {formatAttemptScoreLabel(target)}
        </span>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-slate-500 font-medium">Thời gian nộp:</span>
        <span className="font-semibold text-slate-800 text-right">
          {formatAttemptSubmittedTime(target.submittedAt, target.status)}
        </span>
      </div>
    </div>
  );
}

export function AttemptMoveToTrashModal({
  target,
  busy,
  maskPii = false,
  onClose,
  onConfirm,
}: {
  target: AttemptTrashInfo | null;
  busy: boolean;
  maskPii?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AnimatedModal
      open={Boolean(target)}
      onClose={() => {
        if (!busy) onClose();
      }}
      maxWidthClass="max-w-md"
    >
      {target && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận xóa lượt làm bài vào thùng rác
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Chỉ xử lý duy nhất lượt làm bài được chọn bên dưới.
              </p>
            </div>
          </div>

          <AttemptSummaryBox target={target} maskPii={maskPii} />

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
            Lượt làm bài này sẽ được chuyển vào <strong>Thùng rác</strong>, ẩn
            khỏi lịch sử của sinh viên, giảm đúng <strong>1 lượt đã dùng</strong>{" "}
            và tự tính lại điểm cao nhất cùng thống kê theo các lượt còn lại.
            Không ảnh hưởng lượt khác hay đơn hàng; bạn có thể{" "}
            <strong>Khôi phục</strong> lại bất kỳ lúc nào.
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>{busy ? "Đang chuyển..." : "Xóa vào thùng rác"}</span>
            </button>
          </div>
        </div>
      )}
    </AnimatedModal>
  );
}

export function AttemptPermanentDeleteModal({
  target,
  busy,
  maskPii = false,
  onClose,
  onConfirm,
}: {
  target: AttemptTrashInfo | null;
  busy: boolean;
  maskPii?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AnimatedModal
      open={Boolean(target)}
      onClose={() => {
        if (!busy) onClose();
      }}
      maxWidthClass="max-w-md"
    >
      {target && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-red-900">
                Xác nhận xóa vĩnh viễn lượt làm bài
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Hành động này không thể hoàn tác.
              </p>
            </div>
          </div>

          <AttemptSummaryBox target={target} maskPii={maskPii} />

          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-900">
            Dữ liệu bài làm và chi tiết câu trả lời của <strong>duy nhất lượt này</strong>{" "}
            sẽ bị xóa vĩnh viễn khỏi hệ thống. Các lượt làm khác của sinh viên và
            đơn hàng liên quan vẫn được giữ nguyên.
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>{busy ? "Đang xóa..." : "Xóa vĩnh viễn"}</span>
            </button>
          </div>
        </div>
      )}
    </AnimatedModal>
  );
}

export function AttemptDetailTrashActions({
  attempt,
  examId,
  canManage,
  variant,
}: {
  attempt: AttemptTrashInfo;
  examId: string;
  canManage: boolean;
  variant: "button" | "banner";
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: true });
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [confirmPermanent, setConfirmPermanent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleMoveToTrash() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/teacher/attempts/${attempt.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể chuyển lượt làm bài vào thùng rác.",
          "err"
        );
        return;
      }
      showToast("Đã chuyển lượt làm bài vào thùng rác.", "ok");
      setConfirmTrash(false);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa vào thùng rác.", "err");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/teacher/attempts/${attempt.id}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Không thể khôi phục lượt làm bài.", "err");
        return;
      }
      showToast("Đã khôi phục lượt làm bài thành công!", "ok");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi khôi phục lượt làm bài.", "err");
    } finally {
      setBusy(false);
    }
  }

  async function handlePermanentDelete() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/teacher/attempts/${attempt.id}?permanent=true`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(
          data?.error || "Không thể xóa vĩnh viễn lượt làm bài.",
          "err"
        );
        return;
      }
      showToast("Đã xóa vĩnh viễn lượt làm bài.", "ok");
      setConfirmPermanent(false);
      router.push(`/teacher/exams/${examId}/results`);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi xóa vĩnh viễn.", "err");
    } finally {
      setBusy(false);
    }
  }

  if (variant === "button") {
    if (attempt.deletedAt || !canManage) return null;
    return (
      <>
        <button
          type="button"
          onClick={() => setConfirmTrash(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
        >
          <Trash2 className="h-4 w-4" />
          <span>Xóa vào thùng rác</span>
        </button>

        <AttemptMoveToTrashModal
          target={confirmTrash ? attempt : null}
          busy={busy}
          maskPii={masked}
          onClose={() => setConfirmTrash(false)}
          onConfirm={handleMoveToTrash}
        />
      </>
    );
  }

  if (!attempt.deletedAt) return null;

  return (
    <>
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 text-xs text-amber-950">
          <div className="text-sm font-bold flex items-center gap-1.5">
            <Trash2 className="h-4 w-4 text-amber-700" />
            <span>Lượt làm bài này đang ở trong thùng rác</span>
          </div>
          <div>
            Chuyển vào thùng rác lúc{" "}
            <strong>
              {new Date(attempt.deletedAt).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </strong>
            {attempt.deletedByName ? (
              <>
                {" "}
                bởi{" "}
                <strong>
                  {masked
                    ? maskPiiInText(attempt.deletedByName)
                    : attempt.deletedByName}
                </strong>
              </>
            ) : null}
            . Sinh viên không thấy lượt này và không bị tính vào số lượt đã dùng.
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleRestore}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>Khôi phục</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmPermanent(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa vĩnh viễn</span>
            </button>
          </div>
        )}
      </div>

      <AttemptPermanentDeleteModal
        target={confirmPermanent ? attempt : null}
        busy={busy}
        maskPii={masked}
        onClose={() => setConfirmPermanent(false)}
        onConfirm={handlePermanentDelete}
      />
    </>
  );
}
