"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { extractNameLetterWords } from "@/lib/auth/password";
import { parseBuyerContact } from "@/lib/class-materials";
import {
  maskContact,
  maskDisplayName,
  maskEmail,
  maskPhone,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";

export interface TeacherDashboardOrderItem {
  id: string;
  orderCode: string;
  targetClassId: string;
  classCode: string;
  extraClassCode: string | null;
  buyerDisplayName: string;
  buyerContact: string;
  studentCode: string | null;
  amountVnd: number | null;
  paymentConfirmed: boolean;
  hasBill: boolean;
  createdAtLabel?: string;
}

function getStudentInitial(name: string): string {
  const parts = extractNameLetterWords(name);
  const lastWord = parts[parts.length - 1] || "";
  return (Array.from(lastWord)[0] || "").toUpperCase() || "?";
}

export function TeacherDashboardOrdersBanner({
  pendingOrdersCount,
  pendingOrders,
  recentConfirmedOrders,
}: {
  pendingOrdersCount: number;
  pendingOrders: TeacherDashboardOrderItem[];
  recentConfirmedOrders: TeacherDashboardOrderItem[];
}) {
  const { masked } = useAdminPiiMask({ defaultMasked: false });
  const [recentExpanded, setRecentExpanded] = useState(true);

  if (pendingOrdersCount === 0 && recentConfirmedOrders.length === 0) {
    return null;
  }

  const recentTotalAmount = recentConfirmedOrders.reduce(
    (sum, ord) => sum + (ord.amountVnd && ord.amountVnd > 0 ? ord.amountVnd : 0),
    0
  );

  function formatBuyerLine(ord: TeacherDashboardOrderItem): string {
    const parsedContact = parseBuyerContact(ord.buyerContact);
    const nameStr = masked
      ? maskDisplayName(ord.buyerDisplayName)
      : ord.buyerDisplayName;
    const codeStr = ord.studentCode
      ? ` (${masked ? maskStudentCode(ord.studentCode) : ord.studentCode})`
      : "";
    const displayName = `${nameStr}${codeStr}`;

    if (parsedContact.phone || parsedContact.email) {
      const phoneStr = parsedContact.phone
        ? masked
          ? maskPhone(parsedContact.phone)
          : parsedContact.phone
        : "—";
      const emailStr = parsedContact.email
        ? masked
          ? maskEmail(parsedContact.email)
          : parsedContact.email
        : "—";
      return `${displayName} · SĐT: ${phoneStr} · Gmail: ${emailStr}`;
    }

    const contactStr = masked
      ? maskContact(ord.buyerContact)
      : ord.buyerContact;
    return `${displayName} · ${contactStr}`;
  }

  return (
    <div className="space-y-4">
      {pendingOrdersCount > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              Có{" "}
              <strong>{pendingOrdersCount} đơn đăng ký mua học phần mới</strong>{" "}
              đang chờ bạn kiểm tra / duyệt tay 1 chạm — bấm thẳng vào từng sinh
              viên để mở đúng lớp &amp; đơn đó:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AdminPiiMaskToggle iconOnly className="h-8 w-8 rounded-lg" />
              <Link
                href="/teacher/classes"
                className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Mở Lớp học &amp; Duyệt đơn →
              </Link>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {pendingOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`/teacher/classes?classId=${encodeURIComponent(
                  ord.targetClassId
                )}&tab=materials&orderCode=${encodeURIComponent(ord.orderCode)}`}
                className="flex min-w-0 flex-col gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs transition hover:border-amber-500 hover:bg-amber-50/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-extrabold text-blue-700">
                      {ord.orderCode}
                    </span>
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                      {ord.classCode}
                      {ord.extraClassCode ? `+${ord.extraClassCode}` : ""}
                    </span>
                    {ord.amountVnd !== null && ord.amountVnd !== undefined && (
                      <span
                        className={`font-bold ${
                          ord.amountVnd === 0
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }`}
                      >
                        {ord.amountVnd === 0
                          ? "Miễn phí"
                          : `${ord.amountVnd.toLocaleString("vi-VN")}đ`}
                      </span>
                    )}
                    {ord.hasBill && (
                      <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200">
                        Có ảnh bill
                      </span>
                    )}
                    {ord.paymentConfirmed && (
                      <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                        Đã báo CK
                      </span>
                    )}
                  </div>
                  <div className="break-words [overflow-wrap:anywhere] font-semibold text-slate-900 sm:truncate">
                    {formatBuyerLine(ord)}
                  </div>
                </div>
                <span className="shrink-0 self-start font-bold text-amber-800 sm:self-center">
                  Xem &amp; Duyệt →
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {recentConfirmedOrders.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <h2 className="text-sm font-bold text-slate-900">
                Thanh toán &amp; xác nhận gần đây
              </h2>
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-700">
                {recentConfirmedOrders.length}
              </span>
              {recentTotalAmount > 0 && (
                <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                  {recentTotalAmount.toLocaleString("vi-VN")}đ
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {pendingOrdersCount === 0 && (
                <AdminPiiMaskToggle iconOnly className="h-8 w-8 rounded-lg" />
              )}
              <button
                type="button"
                onClick={() => setRecentExpanded((prev) => !prev)}
                aria-expanded={recentExpanded}
                aria-label={
                  recentExpanded
                    ? "Thu gọn danh sách thanh toán gần đây"
                    : "Mở rộng danh sách thanh toán gần đây"
                }
                title={recentExpanded ? "Thu gọn" : "Mở rộng"}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
              >
                {recentExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
              <Link
                href="/teacher/classes"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
              >
                <span>Quản lý lớp</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {recentExpanded && (
            <div className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {recentConfirmedOrders.map((ord) => {
                const displayName = masked
                  ? maskDisplayName(ord.buyerDisplayName)
                  : ord.buyerDisplayName;
                const displayCode = ord.studentCode
                  ? masked
                    ? maskStudentCode(ord.studentCode)
                    : ord.studentCode
                  : null;
                const initial = masked
                  ? "*"
                  : getStudentInitial(ord.buyerDisplayName);

                return (
                  <Link
                    key={ord.id}
                    href={`/teacher/classes?classId=${encodeURIComponent(
                      ord.targetClassId
                    )}&tab=materials&orderCode=${encodeURIComponent(
                      ord.orderCode
                    )}`}
                    className="group flex min-w-0 items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2.5 transition-all hover:border-emerald-300 hover:bg-emerald-50/30"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100/80 text-xs font-bold text-emerald-800">
                      {initial}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">
                        <span>{displayName}</span>
                        {displayCode && (
                          <span className="ml-1 font-medium text-slate-500">
                            ({displayCode})
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono font-semibold text-blue-700">
                          {ord.orderCode}
                        </span>
                        {ord.createdAtLabel && (
                          <span className="text-slate-500">
                            {ord.createdAtLabel}
                          </span>
                        )}
                        {ord.hasBill && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                            Bill
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 border border-emerald-200/70">
                        {ord.classCode}
                        {ord.extraClassCode ? `+${ord.extraClassCode}` : ""}
                      </span>
                      {ord.amountVnd !== null && ord.amountVnd > 0 && (
                        <span className="text-[11px] font-semibold tabular-nums text-slate-600">
                          {ord.amountVnd.toLocaleString("vi-VN")}đ
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
