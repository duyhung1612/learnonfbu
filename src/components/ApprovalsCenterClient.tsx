"use client";

import { useState } from "react";
import {
  ArchiveRestore,
  CheckCircle2,
  ClipboardList,
  Clock,
  ShieldAlert,
  UserCheck,
  XCircle,
  Loader2,
  History,
  FileSearch,
} from "lucide-react";
import type { ApprovalsDashboardData } from "@/lib/approvals";
import { useToast } from "./ToastProvider";

type ApprovalTab =
  | "ACCOUNTS"
  | "ENROLLMENTS"
  | "SOURCE_REVIEW"
  | "LOGS"
  | "ARCHIVE";

function formatVnDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ApprovalsCenterClient({
  initialData,
}: {
  initialData: ApprovalsDashboardData;
}) {
  const { showToast } = useToast();
  const isAdmin = initialData.viewerRole === "ADMIN";
  const [data, setData] = useState<ApprovalsDashboardData>(initialData);
  const [tab, setTab] = useState<ApprovalTab>(() => {
    if (initialData.counts.pendingAccounts > 0) return "ACCOUNTS";
    if (
      initialData.counts.pendingEnrollments > 0 ||
      initialData.counts.pendingOrders > 0
    ) {
      return "ENROLLMENTS";
    }
    if (
      isAdmin &&
      initialData.counts.sourceReviewUsers +
        initialData.counts.sourceReviewEnrollments >
        0
    ) {
      return "SOURCE_REVIEW";
    }
    return "ACCOUNTS";
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectModal, setRejectModal] = useState<{
    targetType: "ACCOUNT" | "ENROLLMENT" | "ORDER" | "SOURCE_REVIEW_USER" | "SOURCE_REVIEW_ENROLLMENT";
    targetId: string;
    action: "REJECT" | "ARCHIVE_DELETE";
    label: string;
    isPaidOrder?: boolean;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [searchText, setSearchText] = useState("");

  async function refreshData() {
    const res = await fetch("/api/approvals", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as ApprovalsDashboardData;
      setData(json);
    }
  }

  async function submitAction(payload: {
    targetType:
      | "ACCOUNT"
      | "ENROLLMENT"
      | "ORDER"
      | "SOURCE_REVIEW_USER"
      | "SOURCE_REVIEW_ENROLLMENT"
      | "ARCHIVE";
    targetId: string;
    action: "APPROVE" | "REJECT" | "KEEP" | "ARCHIVE_DELETE" | "RESTORE";
    reason?: string;
  }) {
    const key = `${payload.targetType}:${payload.targetId}:${payload.action}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await fetch("/api/approvals/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(json?.error || "Không thể xử lý yêu cầu.", "err");
        return;
      }
      showToast(json?.message || "Đã cập nhật trạng thái thành công.", "ok");
      setRejectModal(null);
      setRejectReason("");
      await refreshData();
    } catch {
      showToast("Lỗi kết nối máy chủ. Vui lòng thử lại.", "err");
    } finally {
      setBusyKey(null);
    }
  }

  const q = searchText.trim().toLowerCase();
  const match = (...fields: Array<string | null | undefined>) => {
    if (!q) return true;
    return fields.some((f) => (f || "").toLowerCase().includes(q));
  };

  const pendingAccounts = data.pendingAccounts.filter((a) =>
    match(a.fullName, a.username, a.email, a.phone, a.major, a.sourceLabel)
  );
  const pendingEnrollments = data.pendingEnrollments.filter((e) =>
    match(
      e.fullName,
      e.username,
      e.email,
      e.phone,
      e.major,
      e.classCode,
      e.className,
      e.orderCode,
      e.sourceLabel
    )
  );
  const pendingOrders = data.pendingOrders.filter((o) =>
    match(
      o.orderCode,
      o.buyerName,
      o.buyerContact,
      o.studentCode,
      o.classCode,
      o.className
    )
  );
  const sourceUsers = data.sourceReviewUsers.filter((u) =>
    match(u.fullName, u.username, u.email, u.phone, u.reason, u.sourceLabel)
  );
  const sourceEnrolls = data.sourceReviewEnrollments.filter((e) =>
    match(e.fullName, e.username, e.classCode, e.reason, e.sourceLabel)
  );

  const totalPendingClasses = data.counts.pendingEnrollments + data.counts.pendingOrders;
  const totalSourceReview =
    data.counts.sourceReviewUsers + data.counts.sourceReviewEnrollments;

  return (
    <div className="space-y-5">
      {/* Thẻ tổng quan nhanh */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setTab("ACCOUNTS")}
          className={`rounded-2xl border p-4 text-left transition ${
            tab === "ACCOUNTS"
              ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200"
              : "border-slate-200 bg-white hover:border-amber-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Chờ duyệt tài khoản</span>
            <UserCheck className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {data.counts.pendingAccounts}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab("ENROLLMENTS")}
          className={`rounded-2xl border p-4 text-left transition ${
            tab === "ENROLLMENTS"
              ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
              : "border-slate-200 bg-white hover:border-blue-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Chờ duyệt vào lớp</span>
            <Clock className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {totalPendingClasses}
          </div>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab("SOURCE_REVIEW")}
            className={`rounded-2xl border p-4 text-left transition ${
              tab === "SOURCE_REVIEW"
                ? "border-purple-500 bg-purple-50 ring-2 ring-purple-200"
                : "border-slate-200 bg-white hover:border-purple-300"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Chờ kiểm tra nguồn</span>
              <FileSearch className="h-4 w-4 text-purple-600" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
              {totalSourceReview}
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab("LOGS")}
          className={`rounded-2xl border p-4 text-left transition ${
            tab === "LOGS"
              ? "border-slate-500 bg-slate-100 ring-2 ring-slate-300"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Nhật ký duyệt</span>
            <History className="h-4 w-4 text-slate-600" />
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {data.auditLogs.length}
          </div>
        </button>
      </div>

      {/* Thanh tab + tìm kiếm */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "ACCOUNTS" as const, label: `Tài khoản (${data.counts.pendingAccounts})` },
            { key: "ENROLLMENTS" as const, label: `Vào lớp & Đơn (${totalPendingClasses})` },
            ...(isAdmin
              ? [
                  {
                    key: "SOURCE_REVIEW" as const,
                    label: `Kiểm tra nguồn (${totalSourceReview})`,
                  },
                ]
              : []),
            { key: "LOGS" as const, label: "Nhật ký duyệt" },
            ...(isAdmin
              ? [
                  {
                    key: "ARCHIVE" as const,
                    label: `Kho lưu trữ (${data.counts.archivedUnrestored})`,
                  },
                ]
              : []),
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                tab === item.key
                  ? "bg-blue-700 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Tìm họ tên, MSSV, Gmail, SĐT, lớp..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600 sm:w-64"
        />
      </div>

      {/* TAB 1: CHỜ DUYỆT TÀI KHOẢN */}
      {tab === "ACCOUNTS" && (
        <section className="space-y-3">
          {pendingAccounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Hiện không có tài khoản nào đang chờ duyệt.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {pendingAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-2xl border border-amber-200 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 break-words">
                        {acc.fullName}
                      </div>
                      <div className="font-mono text-xs font-bold text-blue-700">
                        {acc.username}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      {acc.sourceLabel}
                    </span>
                  </div>

                  <dl className="grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
                    <div className="break-all">
                      <span className="text-slate-500">Gmail:</span>{" "}
                      <strong>{acc.email || "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">SĐT Zalo:</span>{" "}
                      <strong>{acc.phone || "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Ngành:</span>{" "}
                      <strong>{acc.major || "—"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Thời gian:</span>{" "}
                      <strong>{formatVnDateTime(acc.createdAt)}</strong>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-slate-500">Lớp yêu cầu:</span>{" "}
                      <strong>
                        {acc.requestedClasses.length > 0
                          ? acc.requestedClasses.map((c) => c.code).join(", ")
                          : "Chưa chọn lớp"}
                      </strong>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void submitAction({
                          targetType: "ACCOUNT",
                          targetId: acc.id,
                          action: "APPROVE",
                        })
                      }
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {busyKey === `ACCOUNT:${acc.id}:APPROVE` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>Duyệt tài khoản</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => {
                        setRejectReason("");
                        setRejectModal({
                          targetType: "ACCOUNT",
                          targetId: acc.id,
                          action: "REJECT",
                          label: `${acc.fullName} (${acc.username})`,
                        });
                      }}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Từ chối</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: CHỜ DUYỆT VÀO LỚP & ĐƠN THANH TOÁN */}
      {tab === "ENROLLMENTS" && (
        <section className="space-y-4">
          {pendingOrders.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <ClipboardList className="h-4 w-4 text-emerald-700" />
                <span>Đơn đăng ký / Đã thanh toán chờ duyệt ({pendingOrders.length})</span>
              </h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {pendingOrders.map((ord) => {
                  const isPaid = Boolean(ord.paymentConfirmed && (ord.amountVnd ?? 0) > 0);
                  return (
                    <div
                      key={ord.id}
                      className={`rounded-2xl border p-4 shadow-2xs space-y-3 ${
                        isPaid
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-blue-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-extrabold text-blue-700">
                            {ord.orderCode} · {ord.classCode}
                            {ord.extraClassCode ? ` + ${ord.extraClassCode}` : ""}
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {ord.buyerName}
                            {ord.studentCode ? ` (${ord.studentCode})` : ""}
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            isPaid
                              ? "border-emerald-400 bg-emerald-100 text-emerald-900"
                              : "border-amber-300 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {isPaid
                            ? `Đã thanh toán ${(ord.amountVnd ?? 0).toLocaleString("vi-VN")}đ · Chờ duyệt`
                            : ord.amountVnd === 0
                            ? "Lớp miễn phí · Chờ duyệt"
                            : `Chờ thanh toán ${(ord.amountVnd ?? 0).toLocaleString("vi-VN")}đ`}
                        </span>
                      </div>

                      <dl className="grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
                        <div className="sm:col-span-2 break-all">
                          <span className="text-slate-500">Liên hệ:</span>{" "}
                          <strong>{ord.buyerContact}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Thời gian:</span>{" "}
                          <strong>{formatVnDateTime(ord.createdAt)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Cổng TT:</span>{" "}
                          <strong>{ord.paymentProvider}</strong>
                        </div>
                      </dl>

                      {ord.billUrl && (
                        <a
                          href={ord.billUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex text-xs font-bold text-blue-700 underline"
                        >
                          Xem ảnh bill chuyển khoản →
                        </a>
                      )}

                      <div className="flex flex-wrap gap-2 border-t border-slate-200/70 pt-3">
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() =>
                            void submitAction({
                              targetType: "ORDER",
                              targetId: ord.id,
                              action: "APPROVE",
                            })
                          }
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Duyệt &amp; Mở lớp</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => {
                            setRejectReason("");
                            setRejectModal({
                              targetType: "ORDER",
                              targetId: ord.id,
                              action: "REJECT",
                              label: `Đơn ${ord.orderCode} — ${ord.buyerName}`,
                              isPaidOrder: isPaid,
                            });
                          }}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Từ chối</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <h2 className="text-sm font-extrabold text-slate-900">
              Yêu cầu vào lớp đang chờ duyệt ({pendingEnrollments.length})
            </h2>
            {pendingEnrollments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                Hiện không có yêu cầu vào lớp nào đang chờ duyệt.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {pendingEnrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="rounded-2xl border border-blue-200 bg-white p-4 shadow-2xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          {enr.fullName}{" "}
                          <span className="font-mono text-xs text-blue-700">
                            ({enr.username})
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-700">
                          Lớp: <strong className="text-blue-800">{enr.classCode}</strong> —{" "}
                          {enr.className}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                          {enr.sourceLabel}
                        </span>
                        {enr.paymentConfirmed && (enr.amountVnd ?? 0) > 0 && (
                          <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            Đã TT {(enr.amountVnd ?? 0).toLocaleString("vi-VN")}đ
                          </span>
                        )}
                      </div>
                    </div>

                    <dl className="grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
                      <div className="break-all">
                        <span className="text-slate-500">Gmail:</span>{" "}
                        <strong>{enr.email || "—"}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">SĐT Zalo:</span>{" "}
                        <strong>{enr.phone || "—"}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Ngành:</span>{" "}
                        <strong>{enr.major || "—"}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Thời gian gửi:</span>{" "}
                        <strong>{formatVnDateTime(enr.requestedAt)}</strong>
                      </div>
                      {enr.orderCode && (
                        <div className="sm:col-span-2">
                          <span className="text-slate-500">Mã đơn:</span>{" "}
                          <strong className="font-mono">{enr.orderCode}</strong>
                        </div>
                      )}
                    </dl>

                    <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          void submitAction({
                            targetType: "ENROLLMENT",
                            targetId: enr.id,
                            action: "APPROVE",
                          })
                        }
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Duyệt vào lớp</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => {
                          setRejectReason("");
                          setRejectModal({
                            targetType: "ENROLLMENT",
                            targetId: enr.id,
                            action: "REJECT",
                            label: `${enr.fullName} (${enr.username}) → ${enr.classCode}`,
                            isPaidOrder: Boolean(enr.paymentConfirmed && (enr.amountVnd ?? 0) > 0),
                          });
                        }}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Từ chối</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: CHỜ KIỂM TRA NGUỒN (ADMIN ONLY) */}
      {isAdmin && tab === "SOURCE_REVIEW" && (
        <section className="space-y-5">
          <div className="rounded-2xl border border-purple-200 bg-purple-50 p-3.5 text-xs text-purple-950">
            <strong>Lưu ý an toàn:</strong> Các tài khoản và quyền vào lớp dưới đây KHÔNG chắc chắn là rác/tự ý nên hệ thống <strong>KHÔNG tự xóa</strong>. Admin kiểm tra rồi chọn <strong>Giữ lại</strong> hoặc <strong>Chuyển vào kho lưu trữ</strong> (khôi phục được).
          </div>

          <div className="space-y-2.5">
            <h2 className="text-sm font-extrabold text-slate-900">
              Quyền vào lớp chờ kiểm tra nguồn ({sourceEnrolls.length})
            </h2>
            {sourceEnrolls.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                Không có quyền vào lớp nào chờ kiểm tra nguồn.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {sourceEnrolls.map((e) => (
                  <div
                    key={e.id}
                    className="rounded-2xl border border-purple-200 bg-white p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {e.fullName}{" "}
                          <span className="font-mono text-xs text-blue-700">
                            ({e.username})
                          </span>
                        </div>
                        <div>
                          Lớp: <strong>{e.classCode}</strong> · {e.classAttemptsCount} bài làm trong lớp
                        </div>
                      </div>
                      <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-800">
                        {e.sourceLabel}
                      </span>
                    </div>
                    <p className="rounded-lg bg-slate-50 p-2 text-slate-700">
                      <strong>Lý do giữ chờ kiểm tra:</strong> {e.reason}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          void submitAction({
                            targetType: "SOURCE_REVIEW_ENROLLMENT",
                            targetId: e.id,
                            action: "KEEP",
                          })
                        }
                        className="min-h-[38px] flex-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                      >
                        Xác nhận giữ lớp
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => {
                          setRejectReason(e.reason);
                          setRejectModal({
                            targetType: "SOURCE_REVIEW_ENROLLMENT",
                            targetId: e.id,
                            action: "ARCHIVE_DELETE",
                            label: `Gỡ lớp ${e.classCode} của ${e.username}`,
                          });
                        }}
                        className="min-h-[38px] flex-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Gỡ &amp; lưu trữ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h2 className="text-sm font-extrabold text-slate-900">
              Tài khoản chờ kiểm tra nguồn ({sourceUsers.length})
            </h2>
            {sourceUsers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                Không có tài khoản nào chờ kiểm tra nguồn.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {sourceUsers.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-2xl border border-purple-200 bg-white p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {u.fullName}{" "}
                          <span className="font-mono text-xs text-blue-700">
                            ({u.username})
                          </span>
                        </div>
                        <div className="text-slate-600">
                          Lớp: <strong>{u.classes.join(", ") || "—"}</strong> · {u.attemptsCount} bài làm · Tạo lúc {formatVnDateTime(u.createdAt)}
                        </div>
                      </div>
                      <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-800">
                        {u.sourceLabel}
                      </span>
                    </div>
                    <p className="rounded-lg bg-slate-50 p-2 text-slate-700">
                      <strong>Lý do giữ chờ kiểm tra:</strong> {u.reason}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          void submitAction({
                            targetType: "SOURCE_REVIEW_USER",
                            targetId: u.id,
                            action: "KEEP",
                          })
                        }
                        className="min-h-[38px] flex-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                      >
                        Xác nhận giữ TK
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => {
                          setRejectReason(u.reason);
                          setRejectModal({
                            targetType: "SOURCE_REVIEW_USER",
                            targetId: u.id,
                            action: "ARCHIVE_DELETE",
                            label: `Tài khoản ${u.username} (${u.fullName})`,
                          });
                        }}
                        className="min-h-[38px] flex-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Chuyển lưu trữ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: NHẬT KÝ DUYỆT */}
      {tab === "LOGS" && (
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          {data.auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Chưa có nhật ký duyệt nào.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.auditLogs.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-col gap-1 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-800">
                        {l.actionLabel}
                      </span>
                      <span className="font-mono text-blue-700 font-semibold">
                        {l.actorUsername}
                      </span>
                    </div>
                    <p className="text-slate-700 break-words">{l.detail}</p>
                  </div>
                  <div className="shrink-0 text-[11px] text-slate-500">
                    {formatVnDateTime(l.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: KHO LƯU TRỮ (ADMIN ONLY) */}
      {isAdmin && tab === "ARCHIVE" && (
        <section className="space-y-3">
          {data.archivedRecords.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Kho lưu trữ đang trống.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.archivedRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-800">
                        {rec.entityType === "USER" ? "Tài khoản" : "Quyền vào lớp"}
                      </span>
                      <strong className="text-slate-900">{rec.label}</strong>
                      {rec.restoredAt && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                          Đã khôi phục
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600">{rec.reason}</p>
                    <div className="text-[11px] text-slate-500">
                      Lưu bởi {rec.deletedByUsername || "Hệ thống"} lúc {formatVnDateTime(rec.deletedAt)}
                    </div>
                  </div>
                  {!rec.restoredAt && (
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void submitAction({
                          targetType: "ARCHIVE",
                          targetId: rec.id,
                          action: "RESTORE",
                        })
                      }
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                    >
                      <ArchiveRestore className="h-3.5 w-3.5" />
                      <span>Khôi phục về chờ duyệt</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal nhập lý do từ chối / lưu trữ */}
      {rejectModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 pb-24 sm:pb-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {rejectModal.action === "ARCHIVE_DELETE"
                    ? "Xác nhận chuyển vào kho lưu trữ"
                    : "Xác nhận từ chối yêu cầu"}
                </h3>
                <p className="text-xs text-slate-600">{rejectModal.label}</p>
                {rejectModal.isPaidOrder && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900">
                    Đơn này ĐÃ thanh toán: hệ thống sẽ giữ nguyên đơn và lịch sử thanh toán để Admin xử lý hoàn/đổi, không tự hủy đơn.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="approval-reject-reason"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Lý do (tối thiểu 3 ký tự) *
              </label>
              <textarea
                id="approval-reject-reason"
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Chưa đúng danh sách lớp / Sai thông tin MSSV..."
                className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => setRejectModal(null)}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(busyKey) || rejectReason.trim().length < 3}
                onClick={() =>
                  void submitAction({
                    targetType: rejectModal.targetType,
                    targetId: rejectModal.targetId,
                    action: rejectModal.action,
                    reason: rejectReason.trim(),
                  })
                }
                className="min-h-[40px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {rejectModal.action === "ARCHIVE_DELETE"
                  ? "Chuyển lưu trữ"
                  : "Xác nhận từ chối"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
