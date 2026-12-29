"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Save, ShieldCheck } from "lucide-react";
import { EssaySubtypeKind } from "@/lib/parsers/types";
import { getEssaySubtypeLabel } from "@/lib/exam-sections";
import { useToast } from "./ToastProvider";

export interface EssayGradingRow {
  questionId: string;
  orderIndex: number;
  subtype: EssaySubtypeKind | null;
  content: string;
  promptHint: string | null;
  sampleAnswer: string | null;
  acceptableAnswers: string[];
  explanation: string | null;
  studentAnswer: string;
  autoMatched: boolean;
  essayStatus: string | null;
  initialRatio?: number;
  initialPoints: number;
  maxPoints: number;
  maxPointsRaw?: number;
  initialFeedback: string;
  timeSpentSeconds: number;
}

export interface EssayGradingHistoryEntry {
  at: string;
  byUserId?: string;
  byUsername?: string;
  byName?: string;
  role?: string;
  action: string;
  previousStatus?: string | null;
  nextStatus?: string | null;
  previousScore?: number | null;
  nextScore?: number | null;
  provisionalScore?: number | null;
}

export function TeacherEssayGraderClient(props: {
  attemptId: string;
  essayGradingStatus: string | null;
  userRole: string;
  essaySectionMaxPoints?: number;
  essayGradingHistory?: EssayGradingHistoryEntry[];
  rows: EssayGradingRow[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [items, setItems] = useState(props.rows);
  const [saving, setSaving] = useState(false);

  const isFinalized = props.essayGradingStatus === "TEACHER_FINALIZED";
  const isLockedForTeacher = isFinalized && props.userRole !== "ADMIN";
  const historyList = props.essayGradingHistory || [];

  function getRowMaxRaw(row: EssayGradingRow): number {
    return typeof row.maxPointsRaw === "number" && row.maxPointsRaw > 0
      ? row.maxPointsRaw
      : row.maxPoints;
  }

  function getRowRatio(row: EssayGradingRow): number {
    if (typeof row.initialRatio === "number" && Number.isFinite(row.initialRatio)) {
      return Math.max(0, Math.min(1, row.initialRatio));
    }
    const maxRaw = getRowMaxRaw(row);
    if (maxRaw <= 0) return 0;
    return Math.max(0, Math.min(1, row.initialPoints / maxRaw));
  }

  function formatPerQuestionMax(val: number): string {
    const r2 = Math.round(val * 100) / 100;
    if (Math.abs(r2 - val) > 0.0001) {
      return val.toFixed(4);
    }
    return r2.toFixed(2);
  }

  function updateItem(
    questionId: string,
    patch: Partial<
      Pick<EssayGradingRow, "initialPoints" | "initialRatio" | "initialFeedback">
    >
  ) {
    setItems((prev) =>
      prev.map((row) =>
        row.questionId === questionId ? { ...row, ...patch } : row
      )
    );
  }

  async function submitGrading(finalize: boolean) {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/teacher/attempts/${props.attemptId}/grade-essay`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            finalize,
            grades: items.map((row) => {
              const ratio = getRowRatio(row);
              const maxRaw = getRowMaxRaw(row);
              return {
                questionId: row.questionId,
                scorePoints: Number((ratio * maxRaw).toFixed(4)),
                scoreRatio: ratio,
                feedback: row.initialFeedback,
              };
            }),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể lưu điểm Tự luận.", "err");
        return;
      }
      showToast(data.message || "Đã cập nhật điểm Tự luận!", "ok");
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ khi lưu điểm Tự luận.", "err");
    } finally {
      setSaving(false);
    }
  }

  const maxTotalEssay =
    typeof props.essaySectionMaxPoints === "number" &&
    Number.isFinite(props.essaySectionMaxPoints)
      ? Math.round(props.essaySectionMaxPoints * 100) / 100
      : Math.round(items.reduce((s, r) => s + getRowMaxRaw(r), 0) * 100) / 100;
  const totalEssayScore =
    items.length > 0
      ? Math.round(
          (items.reduce((s, r) => s + getRowRatio(r), 0) / items.length) *
            maxTotalEssay *
            100
        ) / 100
      : 0;

  return (
    <section className="rounded-2xl border border-purple-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              Chấm & Chốt điểm Phần Tự luận
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                isFinalized
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {isFinalized
                ? isLockedForTeacher
                  ? "Đã chốt điểm · Đã khóa sửa"
                  : "Đã chốt điểm chính thức"
                : "Chờ giảng viên xem & chốt điểm"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {isLockedForTeacher ? (
              <>
                Điểm Tự luận đã được chốt chính thức và khóa chỉnh sửa. Nếu cần điều chỉnh, vui lòng liên hệ Quản trị viên (ADMIN) để cập nhật kèm nhật ký kiểm toán.
              </>
            ) : (
              <>
                Web đã đối chiếu sơ bộ (không phân biệt hoa/thường &amp; khoảng trắng thừa). Giảng viên có thể sửa lại điểm bất kỳ câu nào trước khi bấm{" "}
                <strong>Chốt điểm Tự luận</strong> (điểm tạm chưa công bố hay ghi vào điểm chính thức cho đến khi chốt).
              </>
            )}
          </p>
        </div>
        <div className="rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-bold text-purple-950">
          Tổng điểm Tự luận: {totalEssayScore} / {maxTotalEssay}đ
        </div>
      </div>

      <div className="space-y-4">
        {items.map((item) => (
          <div
            key={item.questionId}
            className={`rounded-2xl border p-4 space-y-3 ${
              item.autoMatched
                ? "border-emerald-200 bg-emerald-50/30"
                : "border-amber-200 bg-amber-50/30"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                  Câu {item.orderIndex}
                </span>
                {item.subtype && (
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">
                    {getEssaySubtypeLabel(item.subtype, {
                      content: item.content,
                      promptHint: item.promptHint,
                      sampleAnswer: item.sampleAnswer,
                    })}
                  </span>
                )}
                {item.timeSpentSeconds > 0 && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    Thời gian: {item.timeSpentSeconds}s
                  </span>
                )}
              </div>

              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  item.autoMatched
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {item.autoMatched
                  ? "Web chấm: Khớp đáp án mẫu"
                  : "Cần giảng viên xem lại"}
              </span>
            </div>

            <div className="text-sm font-semibold text-slate-900 whitespace-pre-line">
              {item.content}
            </div>
            {item.promptHint && (
              <div className="rounded-lg bg-white px-3 py-2 text-xs text-slate-600 border border-slate-200">
                <strong>Câu gốc / Gợi ý:</strong> {item.promptHint}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="font-bold text-slate-700 mb-1">
                  Bài làm của sinh viên:
                </div>
                <div className="whitespace-pre-line text-sm text-slate-900">
                  {item.studentAnswer.trim() ? (
                    item.studentAnswer
                  ) : (
                    <span className="italic text-slate-400">
                      (Không nhập câu trả lời)
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                <div className="font-bold text-emerald-900">Đáp án mẫu:</div>
                <div className="text-slate-800">{item.sampleAnswer || "—"}</div>
                {item.acceptableAnswers.length > 0 && (
                  <div className="pt-1 text-[11px] text-slate-600">
                    <strong>Chấp nhận thêm:</strong>{" "}
                    {item.acceptableAnswers.join(" | ")}
                  </div>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[240px_1fr] items-end pt-1">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Điểm câu này (tối đa {formatPerQuestionMax(getRowMaxRaw(item))}đ)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={Number(getRowMaxRaw(item).toFixed(4))}
                    disabled={isLockedForTeacher}
                    value={item.initialPoints}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      const maxRaw = getRowMaxRaw(item);
                      const safeVal = Number.isFinite(val)
                        ? Math.max(0, Math.min(maxRaw, val))
                        : 0;
                      updateItem(item.questionId, {
                        initialPoints: safeVal,
                        initialRatio:
                          maxRaw > 0 ? Math.max(0, Math.min(1, safeVal / maxRaw)) : 0,
                      });
                    }}
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-blue-700 outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={isLockedForTeacher}
                    onClick={() => {
                      const maxRaw = getRowMaxRaw(item);
                      updateItem(item.questionId, {
                        initialPoints: Number(formatPerQuestionMax(maxRaw)),
                        initialRatio: 1,
                      });
                    }}
                    className="whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    Đúng (Max)
                  </button>
                  <button
                    type="button"
                    disabled={isLockedForTeacher}
                    onClick={() =>
                      updateItem(item.questionId, {
                        initialPoints: 0,
                        initialRatio: 0,
                      })
                    }
                    className="whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    0đ
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nhận xét / góp ý cho sinh viên (tùy chọn)
                </label>
                <input
                  type="text"
                  disabled={isLockedForTeacher}
                  value={item.initialFeedback}
                  onChange={(e) =>
                    updateItem(item.questionId, {
                      initialFeedback: e.target.value,
                    })
                  }
                  placeholder="Ví dụ: Đúng ý chính, cần chú ý chia động từ..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {!isLockedForTeacher && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
          {!isFinalized && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitGrading(false)}
              className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span>Lưu chấm tạm</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void submitGrading(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isFinalized ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            <span>
              {isFinalized
                ? "Quản trị viên cập nhật lại điểm (ghi lịch sử)"
                : "Chốt điểm Tự luận"}
            </span>
          </button>
        </div>
      )}

      {historyList.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs space-y-2">
          <div className="font-bold text-slate-700">
            Lịch sử kiểm toán chấm &amp; chốt điểm Tự luận ({historyList.length})
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {[...historyList].reverse().map((h, idx) => (
              <div
                key={`${h.at}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 border border-slate-200/80"
              >
                <div className="text-slate-700">
                  <strong className="font-semibold text-slate-900">
                    {h.byName || h.byUsername || "Giảng viên"}
                  </strong>{" "}
                  ({h.role || "TEACHER"}) ·{" "}
                  <span className="font-semibold text-blue-700">
                    {h.action === "SAVE_DRAFT"
                      ? "Lưu chấm tạm"
                      : h.action === "ADMIN_OVERRIDE_FINALIZE"
                      ? "ADMIN điều chỉnh điểm đã chốt"
                      : "Chốt điểm chính thức"}
                  </span>{" "}
                  ·{" "}
                  {h.nextScore !== null && h.nextScore !== undefined
                    ? `${h.previousScore !== null && h.previousScore !== undefined ? `${h.previousScore}đ → ` : ""}${h.nextScore}/10`
                    : h.provisionalScore !== null && h.provisionalScore !== undefined
                    ? `Tạm tính ${h.provisionalScore}/10`
                    : "Đã lưu"}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {new Date(h.at).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
