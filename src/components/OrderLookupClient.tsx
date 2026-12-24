"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  LogIn,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  LOOKUP_STATUS_META,
  type OrderLookupDisplayStatus,
} from "@/lib/toeic-order-shared";
import {
  resolveMessengerChatHref,
  resolveZaloChatHref,
} from "@/lib/cskh";

interface LookedUpOrder {
  orderCode: string;
  isToeicOrder: boolean;
  classCode: string;
  className: string;
  extraClassCode: string | null;
  amountVnd: number | null;
  displayStatus: OrderLookupDisplayStatus;
  displayMessage: string;
  toeicStatus: string | null;
  maskedBuyerName: string;
  maskedStudentCode: string | null;
  maskedContact: string;
  createdAt: string;
  paidAt: string | null;
  enrolledAt: string | null;
  vietQrUrl: string | null;
  vietQrConfig: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  } | null;
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });
  } catch {
    return iso;
  }
}

export function OrderLookupClient(props: {
  initialOrderCode: string;
  initialToken: string;
  defaultZaloPhone: string;
  defaultMessengerUrl: string;
}) {
  const [orderCode, setOrderCode] = useState(props.initialOrderCode);
  const [verifyContact, setVerifyContact] = useState("");
  const [loading, setLoading] = useState(Boolean(props.initialOrderCode && props.initialToken));
  const [error, setError] = useState("");
  const [result, setResult] = useState<LookedUpOrder | null>(null);
  const [support, setSupport] = useState({
    zaloPhone: props.defaultZaloPhone,
    messengerUrl: props.defaultMessengerUrl,
  });
  const [copiedCode, setCopiedCode] = useState(false);

  const fetchBySignedToken = useCallback(async (code: string, token: string) => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ orderCode: code, token });
      const res = await fetch(`/api/public/material-orders/lookup?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setResult(null);
        setError(
          data?.error ||
            "Link tra cứu đã hết hạn hoặc không hợp lệ. Vui lòng nhập mã đơn kèm MSV/Gmail/SĐT."
        );
        return;
      }
      setResult(data.order);
      if (data.support) setSupport(data.support);
    } catch {
      setError("Lỗi kết nối máy chủ khi tra cứu đơn.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!props.initialOrderCode || !props.initialToken) return;
    let cancelled = false;
    const qs = new URLSearchParams({
      orderCode: props.initialOrderCode,
      token: props.initialToken,
    });
    fetch(`/api/public/material-orders/lookup?${qs.toString()}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setResult(null);
          setError(
            data?.error ||
              "Link tra cứu đã hết hạn hoặc không hợp lệ. Vui lòng nhập mã đơn kèm MSV/Gmail/SĐT."
          );
          return;
        }
        setResult(data.order);
        if (data.support) setSupport(data.support);
      })
      .catch(() => {
        if (!cancelled) setError("Lỗi kết nối máy chủ khi tra cứu đơn.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [props.initialOrderCode, props.initialToken]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/public/material-orders/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: orderCode.trim(),
          verifyContact: verifyContact.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setResult(null);
        setError(
          data?.error ||
            "Không tìm thấy đơn hàng khớp mã đơn và thông tin xác thực."
        );
        return;
      }
      setResult(data.order);
      if (data.support) setSupport(data.support);
    } catch {
      setError("Lỗi kết nối máy chủ khi tra cứu đơn.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh() {
    if (props.initialToken && props.initialOrderCode === result?.orderCode) {
      await fetchBySignedToken(props.initialOrderCode, props.initialToken);
      return;
    }
    if (verifyContact.trim() && orderCode.trim()) {
      const fakeEvent = { preventDefault() {} } as React.FormEvent;
      await handleSubmit(fakeEvent);
    }
  }

  async function handleCopyMemo(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  }

  const zalo = resolveZaloChatHref(support.zaloPhone);
  const messenger = resolveMessengerChatHref(support.messengerUrl);
  const statusMeta = result ? LOOKUP_STATUS_META[result.displayStatus] : null;

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="lookup-order-code"
              className="block text-xs font-bold text-slate-700"
            >
              Mã đơn hàng
            </label>
            <input
              id="lookup-order-code"
              type="text"
              required
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value.toUpperCase())}
              placeholder="VD: FBUT1234A9F2"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono uppercase outline-none focus:border-blue-600"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="lookup-verify-contact"
              className="block text-xs font-bold text-slate-700"
            >
              MSV, Gmail hoặc SĐT đã đăng ký
            </label>
            <input
              id="lookup-verify-contact"
              type="text"
              required
              value={verifyContact}
              onChange={(e) => setVerifyContact(e.target.value)}
              placeholder="Nhập đúng thông tin để bảo mật"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-blue-800 disabled:opacity-60 sm:w-auto"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          <span>Tra cứu trạng thái đơn</span>
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
      )}

      {result && statusMeta && (
        <section
          data-testid="order-lookup-result"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-base font-extrabold text-blue-700">
                  {result.orderCode}
                </span>
                <span
                  data-testid="order-lookup-status-badge"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-bold ${statusMeta.badgeCls}`}
                >
                  {result.displayStatus === "ENROLLED" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : result.displayStatus === "ERROR_CONTACT_SUPPORT" ? (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" />
                  )}
                  <span>{statusMeta.label}</span>
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Lớp: <strong>{result.classCode}</strong> — {result.className}
                {result.extraClassCode ? ` + ${result.extraClassCode}` : ""}
              </p>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRefresh()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Làm mới trạng thái</span>
            </button>
          </div>

          <div className="p-5 space-y-5">
            <p className="text-sm font-medium leading-relaxed text-slate-800">
              {result.displayMessage}
            </p>

            {/* Thông tin cá nhân luôn được che */}
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Người đăng ký:</span>{" "}
                <strong className="text-slate-900">{result.maskedBuyerName}</strong>
              </div>
              <div>
                <span className="text-slate-500">MSV:</span>{" "}
                <strong className="font-mono text-slate-900">
                  {result.maskedStudentCode || "—"}
                </strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Liên hệ (đã che):</span>{" "}
                <strong className="font-mono text-slate-900">
                  {result.maskedContact}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Học phí đơn:</span>{" "}
                <strong className="tabular-nums text-slate-900">
                  {typeof result.amountVnd === "number"
                    ? result.amountVnd === 0
                      ? "Miễn phí / Không thu thêm"
                      : `${result.amountVnd.toLocaleString("vi-VN")}đ`
                    : "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Thời gian tạo đơn:</span>{" "}
                <strong className="text-slate-900">
                  {fmtDateTime(result.createdAt)}
                </strong>
              </div>
              {result.paidAt && (
                <div>
                  <span className="text-slate-500">Đã nhận tiền lúc:</span>{" "}
                  <strong className="text-emerald-700">
                    {fmtDateTime(result.paidAt)}
                  </strong>
                </div>
              )}
              {result.enrolledAt && (
                <div>
                  <span className="text-slate-500">Đã vào lớp lúc:</span>{" "}
                  <strong className="text-emerald-700">
                    {fmtDateTime(result.enrolledAt)}
                  </strong>
                </div>
              )}
            </div>

            {result.displayStatus === "WAITING_PAYMENT" && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                <div className="text-xs font-bold text-amber-950">
                  Hướng dẫn chuyển khoản để tự động vào lớp ngay
                </div>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  {result.vietQrUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={result.vietQrUrl}
                      alt={`QR thanh toán ${result.orderCode}`}
                      className="h-48 w-48 shrink-0 rounded-xl border border-slate-200 bg-white p-2 object-contain mx-auto sm:mx-0"
                    />
                  )}
                  <div className="space-y-2 text-xs text-slate-800 flex-1 min-w-0">
                    {result.vietQrConfig && (
                      <>
                        <div>
                          Ngân hàng:{" "}
                          <strong>{result.vietQrConfig.bankCode}</strong>
                        </div>
                        <div>
                          Số tài khoản:{" "}
                          <strong className="font-mono">
                            {result.vietQrConfig.accountNumber}
                          </strong>
                        </div>
                        <div>
                          Chủ tài khoản:{" "}
                          <strong>{result.vietQrConfig.accountName}</strong>
                        </div>
                      </>
                    )}
                    <div>
                      Số tiền chính xác:{" "}
                      <strong className="text-amber-900">
                        {typeof result.amountVnd === "number"
                          ? `${result.amountVnd.toLocaleString("vi-VN")}đ`
                          : "30.000đ"}
                      </strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span>Nội dung CK bắt buộc:</span>
                      <span className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 font-mono font-extrabold text-blue-700">
                        {result.orderCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyMemo(result.orderCode)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span>Đã copy</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy mã</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="rounded-lg border border-amber-200 bg-white/80 px-2.5 py-1.5 text-[11px] text-amber-950">
                      Quét QR bằng app ngân hàng sẽ tự điền sẵn số tiền và mã nội dung chuyển khoản — vui lòng <strong>KHÔNG sửa nội dung</strong> để hệ thống tự duyệt ngay. Nếu chưa thấy email, kiểm tra thêm mục <strong>Spam / Quảng cáo</strong>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {result.displayStatus === "ENROLLED" && (
              <div className="flex flex-wrap gap-2.5">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Đăng nhập vào học ngay</span>
                </Link>
              </div>
            )}

            {result.displayStatus === "ERROR_CONTACT_SUPPORT" && (
              <div className="flex flex-wrap gap-2.5">
                <a
                  href={zalo.zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-700"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Nhắn Zalo CSKH ({zalo.digits})</span>
                </a>
                <a
                  href={messenger.chatHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Nhắn Messenger CSKH</span>
                </a>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
