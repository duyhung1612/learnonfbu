"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Loader2,
  PlayCircle,
  PlusCircle,
} from "lucide-react";
import { formatMaterialPriceVnd } from "@/lib/class-materials";
import type { QuestionKind } from "@/lib/parsers/types";
import { AnimatedModal } from "./MotionPrimitives";
import {
  CheckoutOrderPayload,
  OrderCheckoutPanel,
} from "./OrderCheckoutPanel";

export function StudentExamStartButton(props: {
  examId: string;
  hasActiveAttempt: boolean;
  canStart: boolean;
  disabledReason?: string;
  exhausted?: boolean;
  expiredByBatch?: boolean;
  primaryClassId?: string | null;
  primaryClassCode?: string | null;
  buyerName?: string;
  studentCode?: string;
  extraAttemptsPrice?: number;
  extraAttemptsCount?: number;
  messengerUrl?: string | null;
  zaloPhone?: string | null;
  initialSection?: QuestionKind | null;
  initialUnit?: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [topupOpen, setTopupOpen] = useState(false);
  const [topupContact, setTopupContact] = useState("");
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupError, setTopupError] = useState("");
  const [topupOrder, setTopupOrder] = useState<CheckoutOrderPayload | null>(null);

  const extraPrice = props.extraAttemptsPrice ?? 15000;
  const extraCount = props.extraAttemptsCount ?? 3;

  async function handleStart() {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/student/exams/${props.examId}/start`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể bắt đầu làm bài.");
        setLoading(false);
        return;
      }
      const params = new URLSearchParams();
      if (props.initialSection) {
        params.set("section", props.initialSection);
      }
      if (props.initialUnit) {
        params.set("unit", props.initialUnit);
      }
      const qs = params.toString();
      router.push(`/student/attempts/${data.attemptId}${qs ? `?${qs}` : ""}`);
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
      setLoading(false);
    }
  }

  async function handleCreateExtraAttemptsOrder(e: React.FormEvent) {
    e.preventDefault();
    if (topupLoading) return;
    setTopupError("");

    if (!props.primaryClassId) {
      setTopupError("Chưa xác định được lớp học phần để tạo đơn mua thêm lượt.");
      return;
    }
    if (topupContact.trim().length < 4) {
      setTopupError("Vui lòng nhập SĐT Zalo hoặc Gmail liên hệ.");
      return;
    }

    setTopupLoading(true);
    try {
      const res = await fetch("/api/public/material-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: props.primaryClassId,
          targetExamId: props.examId,
          orderType: "EXTRA_ATTEMPTS",
          paymentProvider: "SEPAY_VIETQR",
          buyerName: props.buyerName || props.studentCode || "Sinh viên FBU",
          buyerContact: topupContact.trim(),
          studentCode: props.studentCode || null,
          note: `Mua thêm ${extraCount} lượt làm bài (${props.examId})`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTopupError(data.error || "Không thể tạo đơn mua thêm lượt.");
        return;
      }
      setTopupOrder({
        orderCode: data.order.orderCode,
        orderType: "EXTRA_ATTEMPTS",
        classCode: data.order.classCode,
        className: data.order.className,
        buyerName: data.order.buyerName,
        buyerContact: data.order.buyerContact,
        studentCode: data.order.studentCode,
        amountVnd: data.order.amountVnd,
        batchName: data.order.batchName,
        batchEndsAt: data.order.batchEndsAt,
        paymentNote: data.order.paymentNote,
        vietQrUrl: data.vietQrUrl,
        vietQrConfig: data.vietQrConfig,
        momoAvailable: data.momoAvailable,
        statusToken: data.statusToken,
      });
    } catch {
      setTopupError("Lỗi kết nối khi tạo đơn mua thêm lượt.");
    } finally {
      setTopupLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {props.canStart ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleStart}
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-700 px-10 py-4 text-lg font-extrabold text-white shadow-md transition-all duration-150 hover:bg-blue-800 active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:min-w-[320px]"
          >
            {loading ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <PlayCircle className="h-6 w-6" />
            )}
            <span>
              {loading
                ? "Đang chuẩn bị đề..."
                : props.hasActiveAttempt
                ? "Tiếp tục làm bài đang dở"
                : "Bắt đầu làm bài ngay"}
            </span>
          </button>
          <Link
            href="/student"
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
          >
            ← Quay lại danh sách
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
            {props.disabledReason || "Hiện chưa thể bắt đầu làm bài này."}
          </div>

          {props.exhausted && !props.expiredByBatch && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="buy-extra-attempts-btn"
                onClick={() => {
                  setTopupError("");
                  setTopupOrder(null);
                  setTopupOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:brightness-105"
              >
                <PlusCircle className="h-4 w-4 shrink-0" />
                <span>
                  Mua thêm {extraCount} lượt — {formatMaterialPriceVnd(extraPrice)}
                </span>
              </button>
              <Link
                href="/student"
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
              >
                ← Quay lại danh sách
              </Link>
            </div>
          )}
        </div>
      )}

      <AnimatedModal
        open={topupOpen}
        onClose={() => setTopupOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                Mua thêm +{extraCount} lượt làm bài — {formatMaterialPriceVnd(extraPrice)}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Sau khi thanh toán xong, hệ thống tự cộng đúng +{extraCount} lượt vào bài kiểm tra này trong đợt hiện tại.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTopupOpen(false)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
            >
              Đóng
            </button>
          </div>

          {topupOrder ? (
            <OrderCheckoutPanel
              order={topupOrder}
              messengerUrl={props.messengerUrl}
              zaloPhone={props.zaloPhone}
              onFulfilled={() => {
                router.refresh();
              }}
            />
          ) : (
            <form onSubmit={handleCreateExtraAttemptsOrder} className="space-y-3">
              {topupError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {topupError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  SĐT Zalo hoặc Email Gmail nhận xác nhận *
                </label>
                <input
                  type="text"
                  required
                  value={topupContact}
                  onChange={(e) => setTopupContact(e.target.value)}
                  placeholder="Ví dụ: 0912345678 hoặc sinhvien@gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTopupOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={topupLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {topupLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Tạo mã QR thanh toán {formatMaterialPriceVnd(extraPrice)}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </AnimatedModal>
    </div>
  );
}
