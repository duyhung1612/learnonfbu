"use client";

import Link from "next/link";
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
  const { masked } = useAdminPiiMask({ defaultMasked: true });

  if (pendingOrdersCount === 0 && recentConfirmedOrders.length === 0) {
    return null;
  }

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
              đang chờ bạn kiểm tra / duyệt tay 1 chạm — bấm thẳng vào từng học
              sinh để mở đúng lớp &amp; đơn đó:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AdminPiiMaskToggle defaultMasked />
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
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs transition hover:border-amber-500 hover:bg-amber-50/40"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-extrabold text-blue-700">
                      {ord.orderCode}
                    </span>
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                      {ord.classCode}
                      {ord.extraClassCode ? `+${ord.extraClassCode}` : ""}
                    </span>
                    {ord.amountVnd && (
                      <span className="font-bold text-amber-700">
                        {ord.amountVnd.toLocaleString("vi-VN")}đ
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
                  <div className="truncate font-semibold text-slate-900">
                    {formatBuyerLine(ord)}
                  </div>
                </div>
                <span className="shrink-0 font-bold text-amber-800">
                  Xem &amp; Duyệt →
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {recentConfirmedOrders.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm">
              Học sinh vừa thanh toán &amp; xác nhận gần đây (
              {recentConfirmedOrders.length})
            </strong>
            <div className="flex flex-wrap items-center gap-2">
              {pendingOrdersCount === 0 && <AdminPiiMaskToggle defaultMasked />}
              <Link
                href="/teacher/classes"
                className="font-bold text-emerald-800 hover:underline"
              >
                Xem trong Quản lý lớp học phần →
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentConfirmedOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`/teacher/classes?classId=${encodeURIComponent(
                  ord.targetClassId
                )}&tab=materials&orderCode=${encodeURIComponent(ord.orderCode)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 font-medium text-slate-800 hover:border-emerald-500"
              >
                <span className="font-mono font-bold text-blue-700">
                  {ord.orderCode}
                </span>
                <span>·</span>
                <strong>
                  {masked
                    ? maskDisplayName(ord.buyerDisplayName)
                    : ord.buyerDisplayName}
                </strong>
                {ord.studentCode ? (
                  <span>
                    (
                    {masked
                      ? maskStudentCode(ord.studentCode)
                      : ord.studentCode}
                    )
                  </span>
                ) : null}
                <span>·</span>
                <span className="font-bold text-emerald-700">
                  {ord.classCode}
                  {ord.extraClassCode ? `+${ord.extraClassCode}` : ""}
                </span>
                {ord.hasBill && (
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                    Bill
                  </span>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
