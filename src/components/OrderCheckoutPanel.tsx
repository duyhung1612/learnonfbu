"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import { formatMaterialPriceVnd } from "@/lib/class-materials";
import {
  resolveMessengerChatHref,
  resolveZaloChatHref,
} from "@/lib/cskh";

export interface CheckoutOrderPayload {
  orderCode: string;
  orderType: "SINGLE_MODULE" | "BUNDLE_2_MODULES" | "EXTRA_ATTEMPTS";
  classCode: string;
  className: string;
  extraClassCode?: string | null;
  extraClassName?: string | null;
  buyerName: string;
  buyerContact: string;
  studentCode?: string | null;
  amountVnd: number | null;
  batchName?: string | null;
  batchEndsAt?: string | null;
  paymentNote?: string | null;
  vietQrUrl?: string | null;
  vietQrConfig?: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  } | null;
  momoAvailable?: boolean;
  statusToken?: string;
}

export function OrderCheckoutPanel(props: {
  order: CheckoutOrderPayload;
  messengerUrl?: string | null;
  zaloPhone?: string | null;
  onFulfilled?: () => void;
}) {
  const [status, setStatus] = useState<"PENDING" | "CONFIRMED" | "CANCELLED">("PENDING");
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [momoLoading, setMomoLoading] = useState(false);
  const [momoError, setMomoError] = useState("");
  const [momoData, setMomoData] = useState<{
    payUrl?: string;
    qrCodeUrl?: string;
    isProduction?: boolean;
  } | null>(null);

  const messenger = resolveMessengerChatHref(props.messengerUrl);
  const zalo = resolveZaloChatHref(props.zaloPhone);

  async function checkOrderStatusOnce() {
    if (!props.order.statusToken) return;
    setCheckingStatus(true);
    try {
      const qs = new URLSearchParams({
        orderCode: props.order.orderCode,
        token: props.order.statusToken,
      });
      const res = await fetch(`/api/public/material-orders/status?${qs.toString()}`);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        setStatus(data.status);
        if (data.status === "CONFIRMED") {
          props.onFulfilled?.();
        }
      }
    } finally {
      setCheckingStatus(false);
    }
  }

  useEffect(() => {
    if (status !== "PENDING" || !props.order.statusToken) return;
    const timer = setInterval(() => {
      void checkOrderStatusOnce();
    }, 3500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.order.orderCode, props.order.statusToken, status]);

  async function handleCopyMemo() {
    try {
      await navigator.clipboard.writeText(props.order.orderCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  }

  async function handleCreateMomo() {
    if (momoLoading) return;
    setMomoError("");
    setMomoLoading(true);
    try {
      const res = await fetch("/api/payments/momo/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: props.order.orderCode,
          statusToken: props.order.statusToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMomoError(data.error || "Không thể tạo mã thanh toán MoMo lúc này.");
        return;
      }
      setMomoData({
        payUrl: data.payUrl,
        qrCodeUrl: data.qrCodeUrl,
        isProduction: data.isProduction,
      });
    } catch {
      setMomoError("Lỗi kết nối khi gọi cổng MoMo.");
    } finally {
      setMomoLoading(false);
    }
  }

  if (status === "CONFIRMED") {
    return (
      <div
        data-testid="order-fulfilled-banner"
        className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 space-y-2 text-emerald-900"
      >
        <div className="flex items-center gap-2 font-extrabold text-base">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
          <span>Thanh toán thành công — Đã tự động mở gói!</span>
        </div>
        <p className="text-xs leading-relaxed">
          Đơn <strong className="font-mono">{props.order.orderCode}</strong> đã được hệ thống xác nhận tự động.
          {props.order.orderType === "EXTRA_ATTEMPTS"
            ? " Đã cộng thêm +3 lượt làm bài vào đề kiểm tra này."
            : ` Đã mở quyền học phần ${props.order.classCode}${
                props.order.extraClassCode ? ` & ${props.order.extraClassCode}` : ""
              } (3 lượt/bài trong đợt).`}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-extrabold text-slate-900">
              Mã đơn hàng:{" "}
              <span className="font-mono text-blue-700">{props.order.orderCode}</span>
            </div>
            <div className="text-xs text-slate-600">
              Số tiền cần thanh toán:{" "}
              <strong className="text-amber-700">
                {formatMaterialPriceVnd(props.order.amountVnd)}
              </strong>
              {props.order.batchEndsAt && (
                <span>
                  {" "}
                  · Hạn đợt:{" "}
                  {new Date(props.order.batchEndsAt).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void checkOrderStatusOnce()}
            disabled={checkingStatus}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingStatus ? "animate-spin" : ""}`} />
            <span>Kiểm tra tự động</span>
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {/* CỘT 1: VIETQR + SEPAY TỰ ĐỘNG */}
          <div className="rounded-xl border border-blue-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-blue-800">
              <QrCode className="h-4 w-4 text-blue-700" />
              <span>Chuyển khoản VietQR tự động (SePay)</span>
            </div>

            {props.order.vietQrUrl ? (
              <div className="flex flex-col items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={props.order.vietQrUrl}
                  alt={`QR chuyển khoản ${props.order.orderCode}`}
                  className="h-44 w-44 rounded-lg border border-slate-200 object-contain bg-white"
                />
                {props.order.vietQrConfig && (
                  <div className="text-[11px] text-center text-slate-600">
                    {props.order.vietQrConfig.bankCode} · STK:{" "}
                    <strong className="font-mono">
                      {props.order.vietQrConfig.accountNumber}
                    </strong>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                {props.order.paymentNote ||
                  "Chuyển khoản theo thông tin Admin cung cấp và ghi đúng mã đơn bên dưới."}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 border border-slate-200 text-xs">
              <span>
                Nội dung CK bắt buộc:{" "}
                <strong className="font-mono text-blue-700">
                  {props.order.orderCode}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyMemo()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-blue-50"
              >
                {copiedCode ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>Copy</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Nhập đúng mã đơn &amp; đúng số tiền — hệ thống tự mở khóa trong ~5 giây sau khi chuyển khoản.
            </p>
          </div>

          {/* CỘT 2: MOMO BUSINESS + CSKH DỰ PHÒNG */}
          <div className="rounded-xl border border-pink-200 bg-white p-3.5 space-y-2.5 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-pink-800">
                <Smartphone className="h-4 w-4 text-pink-600" />
                <span>Thanh toán Ví MoMo</span>
              </div>

              {momoData ? (
                <div className="space-y-2 text-center">
                  {momoData.qrCodeUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={momoData.qrCodeUrl}
                      alt="QR MoMo"
                      className="mx-auto h-36 w-36 rounded-lg border border-pink-200 object-contain"
                    />
                  )}
                  {momoData.payUrl && (
                    <a
                      href={momoData.payUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#A50064] px-3 py-2 text-xs font-bold text-white hover:brightness-110"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>
                        Mở cổng MoMo ({momoData.isProduction ? "Thật" : "Test"})
                      </span>
                    </a>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={momoLoading || !props.order.momoAvailable}
                    onClick={() => void handleCreateMomo()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#A50064] px-3 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {momoLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>
                      {props.order.momoAvailable
                        ? "Lấy mã QR / Link MoMo"
                        : "MoMo đang chờ kích hoạt (dùng VietQR)"}
                    </span>
                  </button>
                  {momoError && (
                    <p className="text-[11px] text-rose-700">{momoError}</p>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-2 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                Cần duyệt tay 1 chạm ngay? Gửi mã đơn qua CSKH:
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={messenger.chatHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0084FF] px-2.5 py-1.5 text-[11px] font-bold text-white hover:brightness-110"
                >
                  <MessageCircle className="h-3 w-3" />
                  <span>Messenger</span>
                </a>
                <a
                  href={zalo.zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0068FF] px-2.5 py-1.5 text-[11px] font-bold text-white hover:brightness-110"
                >
                  <MessageCircle className="h-3 w-3" />
                  <span>Zalo {zalo.digits}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
