"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Shuffle,
  Smartphone,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import {
  formatBuyerContact,
  formatMaterialPriceVnd,
  LEGACY_PENDING_CONTACT_TEXT,
  parseBuyerContact,
  PLACEHOLDER_BUYER_NAME_TEXT,
} from "@/lib/class-materials";
import {
  resolveMessengerChatHref,
  resolveZaloChatHref,
} from "@/lib/cskh";
import { BatchDeadlineCountdown } from "./BatchDeadlineCountdown";
import { BuyerContactBadges } from "./BuyerContactBadges";
import { IS_TURNSTILE_CLIENT_ENABLED, TurnstileWidget } from "./TurnstileWidget";

export interface CheckoutOrderPayload {
  orderCode: string;
  orderType: "SINGLE_MODULE" | "BUNDLE_2_MODULES" | "EXTRA_ATTEMPTS";
  classCode: string;
  className: string;
  extraClassCode?: string | null;
  extraClassName?: string | null;
  buyerName: string;
  buyerContact?: string | null;
  buyerPhone?: string | null;
  buyerEmail?: string | null;
  maskedContact?: string | null;
  studentCode?: string | null;
  maskedStudentCode?: string | null;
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
  status?: "PENDING" | "CONFIRMED" | "CANCELLED";
  approvalStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  rejectionReason?: string | null;
  requiresApproval?: boolean;
  paymentConfirmed?: boolean;
  hasLinkedStudent?: boolean;
  hasBill?: boolean;
  billUrl?: string | null;
  isFreeEnrollment?: boolean;
  accountCreated?: boolean;
  credentialsEmailed?: boolean;
  autoSignedIn?: boolean;
  accountIssuanceBlockedReason?: string | null;
}

interface ClaimAccountSuccess {
  username: string;
  fullName: string;
  tempPassword: string | null;
  mustChangePassword: boolean;
  enrolledClassCodes: string[];
  redirectTo: string;
  message?: string;
}

export function OrderCheckoutPanel(props: {
  order: CheckoutOrderPayload;
  messengerUrl?: string | null;
  zaloPhone?: string | null;
  onFulfilled?: () => void;
  onOrderClaimed?: () => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<"PENDING" | "CONFIRMED" | "CANCELLED">(
    props.order.status ?? "PENDING"
  );
  const [approvalStatus, setApprovalStatus] = useState<
    "PENDING" | "APPROVED" | "REJECTED" | null
  >(props.order.approvalStatus ?? (props.order.requiresApproval ? "PENDING" : null));
  const [rejectionReason, setRejectionReason] = useState<string | null>(
    props.order.rejectionReason ?? null
  );
  const [manualChecking, setManualChecking] = useState(false);
  const [manualCheckNotice, setManualCheckNotice] = useState<string>("");
  const [loadedQrUrl, setLoadedQrUrl] = useState<string | null>(null);
  const [errorQrUrl, setErrorQrUrl] = useState<string | null>(null);
  const qrImgState: "loading" | "loaded" | "error" =
    props.order.vietQrUrl && errorQrUrl === props.order.vietQrUrl
      ? "error"
      : props.order.vietQrUrl && loadedQrUrl === props.order.vietQrUrl
      ? "loaded"
      : "loading";
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCred, setCopiedCred] = useState<"user" | "pass" | null>(null);

  const [hasLinkedStudent, setHasLinkedStudent] = useState(
    Boolean(props.order.hasLinkedStudent)
  );
  const [linkedUsername, setLinkedUsername] = useState<string | null>(
    props.order.studentCode ?? null
  );
  const [hasBill, setHasBill] = useState(Boolean(props.order.hasBill));
  const [billUrl, setBillUrl] = useState<string | null>(props.order.billUrl ?? null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(
    Boolean(props.order.paymentConfirmed)
  );

  const initialParsedContact = parseBuyerContact(props.order.buyerContact);
  const initialCombinedContact =
    formatBuyerContact({
      phone: props.order.buyerPhone || initialParsedContact.phone,
      email: props.order.buyerEmail || initialParsedContact.email,
    }) ||
    (props.order.buyerContact &&
    props.order.buyerContact !== LEGACY_PENDING_CONTACT_TEXT
      ? props.order.buyerContact
      : "");
  const initialCleanName =
    props.order.buyerName && props.order.buyerName !== PLACEHOLDER_BUYER_NAME_TEXT
      ? props.order.buyerName
      : "";

  const [displayBuyerName, setDisplayBuyerName] = useState(
    initialCleanName || props.order.buyerName
  );
  const [displayBuyerContact, setDisplayBuyerContact] = useState(
    initialCombinedContact
  );
  const [displayBuyerPhone, setDisplayBuyerPhone] = useState<string | null>(
    props.order.buyerPhone ?? initialParsedContact.phone
  );
  const [displayBuyerEmail, setDisplayBuyerEmail] = useState<string | null>(
    props.order.buyerEmail ?? initialParsedContact.email
  );
  const [displayMaskedContact, setDisplayMaskedContact] = useState<string | null>(
    props.order.maskedContact ?? null
  );

  // Bước 2: Gửi thông tin + ảnh bill + xác nhận đã CK sau khi quét QR
  const [showManualTransfer, setShowManualTransfer] = useState(false);
  const [transferBuyerName, setTransferBuyerName] = useState(initialCleanName);
  const [transferBuyerContact, setTransferBuyerContact] = useState(
    initialCombinedContact
  );
  const [transferStudentCode, setTransferStudentCode] = useState(
    props.order.studentCode ?? ""
  );
  const [transferNote, setTransferNote] = useState("");
  const [selectedBillFile, setSelectedBillFile] = useState<File | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferMsg, setTransferMsg] = useState("");
  const [transferErr, setTransferErr] = useState("");

  // Bước 3: Sau thanh toán CONFIRMED — tạo mới, gắn vào TK đã có hoặc nhận tài khoản ngẫu nhiên
  const [claimMode, setClaimMode] = useState<"CUSTOM" | "RANDOM">("CUSTOM");
  const [customFlow, setCustomFlow] = useState<"NEW" | "EXISTING">("NEW");
  const [showClaimPw, setShowClaimPw] = useState(false);
  const [showClaimConfirmPw, setShowClaimConfirmPw] = useState(false);
  const [claimName, setClaimName] = useState(initialCleanName);
  const [claimContact, setClaimContact] = useState(initialCombinedContact);
  const [claimUsername, setClaimUsername] = useState(
    props.order.studentCode ?? ""
  );
  const [claimPassword, setClaimPassword] = useState("");
  const [claimConfirmPassword, setClaimConfirmPassword] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimErr, setClaimErr] = useState("");
  const [claimTurnstileToken, setClaimTurnstileToken] = useState("");
  const [claimTurnstileReset, setClaimTurnstileReset] = useState(0);
  const [claimSuccess, setClaimSuccess] = useState<ClaimAccountSuccess | null>(null);

  // MoMo
  const [momoLoading, setMomoLoading] = useState(false);
  const [momoError, setMomoError] = useState("");
  const [momoData, setMomoData] = useState<{
    payUrl?: string;
    qrCodeUrl?: string;
    isProduction?: boolean;
  } | null>(null);

  const messenger = resolveMessengerChatHref(props.messengerUrl);
  const zalo = resolveZaloChatHref(props.zaloPhone);

  async function checkOrderStatusOnce(manual = false) {
    if (!props.order.statusToken) {
      if (manual) {
        setManualCheckNotice("Thiếu mã kiểm tra trạng thái đơn.");
      }
      return;
    }
    if (manual) {
      setManualChecking(true);
      setManualCheckNotice("");
    }
    try {
      const qs = new URLSearchParams({
        orderCode: props.order.orderCode,
        token: props.order.statusToken,
      });
      const res = await fetch(`/api/public/material-orders/status?${qs.toString()}`);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status) {
        setStatus(data.status);
        if (data.approvalStatus) {
          setApprovalStatus(data.approvalStatus);
        }
        if (data.rejectionReason !== undefined) {
          setRejectionReason(data.rejectionReason ?? null);
        }
        if (typeof data.hasLinkedStudent === "boolean") {
          setHasLinkedStudent(data.hasLinkedStudent);
        }
        if (data.linkedUsername) {
          setLinkedUsername(data.linkedUsername);
        }
        if (typeof data.hasBill === "boolean") {
          setHasBill(data.hasBill);
        }
        if (data.billUrl) {
          setBillUrl(data.billUrl);
        }
        if (typeof data.paymentConfirmed === "boolean") {
          setPaymentConfirmed(data.paymentConfirmed);
        }
        if (
          data.buyerName &&
          data.buyerName !== PLACEHOLDER_BUYER_NAME_TEXT
        ) {
          setDisplayBuyerName(data.buyerName);
          setClaimName((prev) => prev || data.buyerName);
          setTransferBuyerName((prev) => prev || data.buyerName);
        }
        if (data.maskedContact) {
          setDisplayMaskedContact(data.maskedContact);
        }
        if (data.buyerPhone) {
          setDisplayBuyerPhone((prev) => prev || data.buyerPhone);
        }
        if (data.buyerEmail) {
          setDisplayBuyerEmail((prev) => prev || data.buyerEmail);
        }
        if (
          data.buyerContact &&
          data.buyerContact !== LEGACY_PENDING_CONTACT_TEXT
        ) {
          setDisplayBuyerContact((prev) => prev || data.buyerContact);
          setClaimContact((prev) => prev || data.buyerContact);
          setTransferBuyerContact((prev) => prev || data.buyerContact);
        }
        if (data.status === "CONFIRMED") {
          setManualCheckNotice("");
          props.onFulfilled?.();
        } else if (manual) {
          const timeLabel = new Date().toLocaleTimeString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          });
          setManualCheckNotice(
            data.status === "CANCELLED"
              ? `Đơn ${props.order.orderCode} đã bị hủy.`
              : `Kiểm tra lúc ${timeLabel}: Chưa ghi nhận chuyển khoản mới cho mã ${props.order.orderCode}. Nếu bạn vừa chuyển xong, vui lòng đợi thêm 5–10 giây hoặc điền thông tin xác nhận chuyển khoản bên dưới.`
          );
        }
      } else if (manual) {
        setManualCheckNotice(
          data?.error || "Không kiểm tra được trạng thái đơn lúc này."
        );
      }
    } catch {
      if (manual) {
        setManualCheckNotice("Lỗi kết nối máy chủ khi kiểm tra giao dịch.");
      }
    } finally {
      if (manual) {
        setManualChecking(false);
      }
    }
  }

  useEffect(() => {
    if (status !== "PENDING" || !props.order.statusToken) return;
    const isFreeApprovalOrder = Boolean(
      props.order.isFreeEnrollment || props.order.amountVnd === 0
    );
    // Chỉ kiểm tra trạng thái đơn khi tab đang hiển thị; đơn miễn phí chờ duyệt thủ công giãn 60s, đơn chuyển khoản giãn 8s -> 15s -> 30s và dừng sau 30 phút.
    const MAX_POLL_WINDOW_MS = 30 * 60 * 1000;
    const startedAt = Date.now();
    let lastCheckedAt = startedAt;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const clearScheduled = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const getNextDelayMs = () => {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= MAX_POLL_WINDOW_MS) return null;
      if (isFreeApprovalOrder) return 60_000;
      if (elapsed < 2 * 60 * 1000) return 8_000;
      if (elapsed < 10 * 60 * 1000) return 15_000;
      return 30_000;
    };

    const scheduleNext = () => {
      clearScheduled();
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const nextDelay = getNextDelayMs();
      if (nextDelay === null) return;
      timeoutId = setTimeout(() => {
        if (cancelled) return;
        if (typeof document !== "undefined" && document.visibilityState !== "visible") {
          return;
        }
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          scheduleNext();
          return;
        }
        lastCheckedAt = Date.now();
        void checkOrderStatusOnce(false).finally(() => {
          scheduleNext();
        });
      }, nextDelay);
    };

    const runImmediateIfDue = () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        clearScheduled();
        return;
      }
      const minGap = isFreeApprovalOrder ? 30_000 : 8_000;
      if (Date.now() - lastCheckedAt >= minGap) {
        lastCheckedAt = Date.now();
        void checkOrderStatusOnce(false).finally(() => {
          scheduleNext();
        });
      } else {
        scheduleNext();
      }
    };

    // Đơn vừa được tạo hoặc vừa được khôi phục trạng thái nên bắt đầu bằng lịch hẹn kế tiếp, tránh bắn lặp ngay lập tức khi mount
    scheduleNext();
    document.addEventListener("visibilitychange", runImmediateIfDue);
    window.addEventListener("online", runImmediateIfDue);

    return () => {
      cancelled = true;
      clearScheduled();
      document.removeEventListener("visibilitychange", runImmediateIfDue);
      window.removeEventListener("online", runImmediateIfDue);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.order.orderCode, props.order.statusToken, status]);

  async function handleCopyText(text: string, kind: "code" | "user" | "pass") {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === "code") {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedCred(kind);
        setTimeout(() => setCopiedCred(null), 2000);
      }
    } catch {
      // ignore
    }
  }

  async function handleQuickUploadBillOnly(file: File) {
    if (!props.order.statusToken || transferBusy) return;
    setTransferErr("");
    setTransferMsg("");
    setTransferBusy(true);
    try {
      const fd = new FormData();
      fd.append("orderCode", props.order.orderCode);
      fd.append("statusToken", props.order.statusToken);
      fd.append("file", file);
      if (transferBuyerName.trim().length >= 2) {
        fd.append("buyerName", transferBuyerName.trim());
      }
      if (transferBuyerContact.trim().length >= 4) {
        fd.append("buyerContact", transferBuyerContact.trim());
      }
      if (transferStudentCode.trim()) {
        fd.append("studentCode", transferStudentCode.trim());
      }
      const res = await fetch("/api/public/material-orders/bill", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setTransferErr(data?.error || "Không thể tải ảnh bill lên.");
        return;
      }
      setHasBill(true);
      setBillUrl(data.billUrl || null);
      setSelectedBillFile(null);
      setTransferMsg("Đã tải ảnh bill chuyển khoản lên thành công!");
    } catch {
      setTransferErr("Lỗi kết nối khi tải ảnh bill.");
    } finally {
      setTransferBusy(false);
    }
  }

  async function handleReportTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!props.order.statusToken || transferBusy) return;
    setTransferErr("");
    setTransferMsg("");

    if (transferBuyerName.trim().length < 2) {
      setTransferErr("Vui lòng nhập họ và tên người chuyển (ít nhất 2 ký tự).");
      return;
    }
    if (transferBuyerContact.trim().length < 4) {
      setTransferErr("Vui lòng nhập SĐT Zalo hoặc Email để giảng viên đối chiếu.");
      return;
    }

    setTransferBusy(true);
    try {
      if (selectedBillFile) {
        const fd = new FormData();
        fd.append("orderCode", props.order.orderCode);
        fd.append("statusToken", props.order.statusToken);
        fd.append("markPaid", "true");
        fd.append("buyerName", transferBuyerName.trim());
        fd.append("buyerContact", transferBuyerContact.trim());
        if (transferStudentCode.trim()) {
          fd.append("studentCode", transferStudentCode.trim());
        }
        if (transferNote.trim()) {
          fd.append("note", transferNote.trim());
        }
        fd.append("file", selectedBillFile);

        const billRes = await fetch("/api/public/material-orders/bill", {
          method: "POST",
          body: fd,
        });
        const billData = await billRes.json().catch(() => null);
        if (!billRes.ok) {
          setTransferErr(billData?.error || "Không thể tải ảnh bill lên.");
          return;
        }
        setHasBill(true);
        setBillUrl(billData.billUrl || null);
        setSelectedBillFile(null);
      }

      const res = await fetch("/api/public/material-orders/report-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: props.order.orderCode,
          statusToken: props.order.statusToken,
          buyerName: transferBuyerName.trim(),
          buyerContact: transferBuyerContact.trim(),
          studentCode: transferStudentCode.trim() || null,
          note: transferNote.trim() || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setTransferErr(data?.error || "Không thể gửi xác nhận chuyển khoản.");
        return;
      }
      setPaymentConfirmed(true);
      setTransferMsg(
        data.message ||
          "Đã gửi xác nhận chuyển khoản & thông tin cho giảng viên kiểm tra."
      );
      if (data.hasLinkedStudent) {
        setHasLinkedStudent(true);
      }
    } catch {
      setTransferErr("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setTransferBusy(false);
    }
  }

  async function handleClaimAccount(mode: "CUSTOM" | "RANDOM") {
    if (!props.order.statusToken || claimBusy) return;
    setClaimErr("");

    if (claimName.trim().length < 2) {
      setClaimErr("Vui lòng nhập họ và tên của bạn (ít nhất 2 ký tự).");
      return;
    }
    if (claimContact.trim().length < 4) {
      setClaimErr("Vui lòng nhập Email (Gmail) hoặc SĐT Zalo nhận tài khoản.");
      return;
    }
    if (mode === "CUSTOM") {
      if (claimUsername.trim().length < 3) {
        setClaimErr("MSV cần ít nhất 3 ký tự.");
        return;
      }
      if (!claimPassword) {
        setClaimErr("Vui lòng nhập mật khẩu.");
        return;
      }
      if (customFlow === "NEW" && claimPassword !== claimConfirmPassword) {
        setClaimErr("Mật khẩu và mật khẩu xác nhận phải giống nhau.");
        return;
      }
    }

    setClaimBusy(true);
    try {
      const payload =
        mode === "RANDOM"
          ? {
              mode: "RANDOM" as const,
              orderCode: props.order.orderCode,
              statusToken: props.order.statusToken,
              buyerName: claimName.trim(),
              buyerContact: claimContact.trim(),
            }
          : {
              mode: "CUSTOM" as const,
              customFlow,
              orderCode: props.order.orderCode,
              statusToken: props.order.statusToken,
              buyerName: claimName.trim(),
              buyerContact: claimContact.trim(),
              username: claimUsername.trim(),
              password: claimPassword,
              confirmPassword:
                customFlow === "EXISTING" ? claimPassword : claimConfirmPassword,
              turnstileToken: claimTurnstileToken || null,
            };

      const res = await fetch("/api/public/material-orders/claim-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (mode === "CUSTOM") {
          setClaimTurnstileReset((k) => k + 1);
          setClaimTurnstileToken("");
        }
        setClaimErr(data?.error || "Không thể kích hoạt tài khoản lúc này.");
        return;
      }

      setHasLinkedStudent(true);
      setLinkedUsername(data.username);
      setClaimSuccess({
        username: data.username,
        fullName: data.fullName,
        tempPassword: data.tempPassword ?? null,
        mustChangePassword: Boolean(data.mustChangePassword),
        enrolledClassCodes: data.enrolledClassCodes ?? [props.order.classCode],
        redirectTo: data.redirectTo || "/student",
        message: data.message,
      });
      props.onOrderClaimed?.();
      router.refresh();
    } catch {
      setClaimErr("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setClaimBusy(false);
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

  const isFreeOrderCheck = Boolean(
    props.order.isFreeEnrollment || props.order.amountVnd === 0
  );

  // TRẠNG THÁI 3: YÊU CẦU BỊ TỪ CHỐI (giữ nguyên đơn nếu đã thanh toán)
  if (approvalStatus === "REJECTED") {
    const isPaidPreserved =
      !isFreeOrderCheck && (status === "CONFIRMED" || paymentConfirmed);
    return (
      <div
        data-testid="order-approval-rejected"
        className="rounded-2xl border border-rose-300 bg-rose-50 p-5 text-xs text-rose-950 space-y-2.5"
      >
        <div className="flex items-center gap-2 font-extrabold text-sm text-rose-900">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <span>
            Yêu cầu chưa được duyệt — Lớp {props.order.classCode}
          </span>
        </div>
        <p className="leading-relaxed">
          Mã yêu cầu: <strong className="font-mono">{props.order.orderCode}</strong>.
          {rejectionReason ? (
            <>
              {" "}
              Lý do: <strong>{rejectionReason}</strong>.
            </>
          ) : (
            " Admin hoặc giảng viên chưa duyệt yêu cầu vào lớp này."
          )}
        </p>
        {isPaidPreserved && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-medium text-amber-950">
            Đơn đã thanh toán của bạn <strong>vẫn được giữ nguyên lịch sử</strong> (không tự hủy). Admin sẽ kiểm tra và hỗ trợ hoàn tiền hoặc đổi lớp.
          </p>
        )}
        <p className="leading-relaxed">
          Cần hỗ trợ, vui lòng liên hệ CSKH/Zalo:{" "}
          <a
            href={zalo.zaloHref}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-rose-900 underline"
          >
            {zalo.digits}
          </a>
          .
        </p>
      </div>
    );
  }

  // TRẠNG THÁI 1 (MIỄN PHÍ): ĐANG CHỜ ADMIN/GIẢNG VIÊN DUYỆT
  if (
    isFreeOrderCheck &&
    status === "PENDING" &&
    (approvalStatus === "PENDING" || props.order.requiresApproval)
  ) {
    return (
      <div
        data-testid="free-enrollment-pending"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3 text-amber-950"
      >
        <div className="flex items-center gap-2 font-extrabold text-base">
          <ShieldAlert className="h-6 w-6 text-amber-600 shrink-0" />
          <span>Đang chờ Admin/giảng viên duyệt vào lớp {props.order.classCode}</span>
        </div>
        <p className="text-xs leading-relaxed">
          Mã yêu cầu: <strong className="font-mono">{props.order.orderCode}</strong> ·{" "}
          <strong className="text-emerald-700">Miễn phí</strong>. Hệ thống đã ghi nhận yêu cầu nhưng{" "}
          <strong>chưa tự mở lớp</strong>. Chỉ khi Admin hoặc giảng viên phụ trách lớp duyệt xong, bạn mới vào lớp làm bài và nhận Gmail xác nhận.
        </p>
        <p className="text-[11px] leading-relaxed text-amber-900">
          Nếu chưa thấy thư báo đã tiếp nhận, kiểm tra mục <strong>Spam/Thư rác</strong> trong Gmail hoặc nhắn CSKH/Zalo:{" "}
          <a
            href={zalo.zaloHref}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline"
          >
            {zalo.digits}
          </a>
          .
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={manualChecking}
            onClick={() => void checkOrderStatusOnce(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            {manualChecking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>Kiểm tra lại trạng thái duyệt</span>
          </button>
        </div>
        {manualCheckNotice && (
          <p className="text-[11px] text-amber-900">{manualCheckNotice}</p>
        )}
      </div>
    );
  }

  if (status === "CANCELLED") {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-xs text-red-900 space-y-1.5">
        <div className="font-extrabold text-sm">Đơn hàng {props.order.orderCode} đã bị hủy</div>
        <p>Nếu bạn đã chuyển khoản cho đơn này, hãy liên hệ Messenger/Zalo {zalo.digits} kèm mã đơn hoặc ảnh bill để được hỗ trợ ngay.</p>
      </div>
    );
  }

  // BƯỚC 3: ĐÃ XÁC NHẬN THANH TOÁN (NHƯNG CHƯA DUYỆT MỞ LỚP)
  if (status === "CONFIRMED" && approvalStatus !== "APPROVED" && !isFreeOrderCheck) {
    return (
      <div
        data-testid="order-paid-pending-approval"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3 text-amber-950"
      >
        <div className="flex items-center gap-2 font-extrabold text-base">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
          <span>Đã ghi nhận thanh toán — Đang chờ duyệt mở lớp</span>
        </div>
        <p className="text-xs leading-relaxed">
          Đơn <strong className="font-mono">{props.order.orderCode}</strong> (
          <strong>{formatMaterialPriceVnd(props.order.amountVnd)}</strong>) đã được ghi nhận thanh toán an toàn cho lớp{" "}
          <strong>
            {props.order.classCode}
            {props.order.extraClassCode ? ` + ${props.order.extraClassCode}` : ""}
          </strong>
          . Tuy nhiên hệ thống <strong>chưa tự mở lớp</strong> cho đến khi Admin hoặc giảng viên phụ trách duyệt xong.
        </p>
        <p className="text-[11px] leading-relaxed text-amber-900">
          Sau khi được duyệt, bạn sẽ nhận thông báo qua Gmail và vào lớp học được ngay. Cần hỗ trợ gấp, liên hệ CSKH/Zalo:{" "}
          <a
            href={zalo.zaloHref}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline"
          >
            {zalo.digits}
          </a>
          .
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={manualChecking}
            onClick={() => void checkOrderStatusOnce(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            {manualChecking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>Kiểm tra lại trạng thái duyệt</span>
          </button>
        </div>
      </div>
    );
  }

  // BƯỚC 3: ĐÃ XÁC NHẬN & ĐÃ ĐƯỢC DUYỆT
  if (status === "CONFIRMED") {
    const isFreeOrder = Boolean(
      props.order.isFreeEnrollment || props.order.amountVnd === 0
    );

    if (isFreeOrder && hasLinkedStudent) {
      return (
        <div
          data-testid="free-enrollment-success"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 space-y-4 text-emerald-950"
        >
          <div className="flex items-center gap-2 font-extrabold text-base">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
            <span>
              Đã vào lớp {props.order.classCode} miễn phí thành công!
            </span>
          </div>

          <p className="text-xs leading-relaxed">
            Mã đăng ký{" "}
            <strong className="font-mono">{props.order.orderCode}</strong> ·{" "}
            <strong className="text-emerald-700">Miễn phí</strong> · Đã mở quyền
            học phần <strong>{props.order.classCode}</strong> (Thường{" "}
            {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài · Premium{" "}
            {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài).
          </p>

          {props.order.accountCreated && linkedUsername ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Tên đăng nhập:{" "}
                    <strong className="font-mono text-sm text-blue-700">
                      {linkedUsername}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(linkedUsername, "user")}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-blue-50"
                  >
                    {copiedCred === "user" ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>Copy</span>
                  </button>
                </div>
                <p className="border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-600">
                  {props.order.credentialsEmailed === false ? (
                    <>
                      Hệ thống chưa gửi được thư mật khẩu tạm tới Gmail{" "}
                      <strong>{displayBuyerEmail || "bạn đã nhập"}</strong> do
                      giới hạn gửi thư tạm thời. Bạn đã được đăng nhập sẵn ở bước
                      kế tiếp để đổi mật khẩu ngay; nếu cần hỗ trợ, nhắn Zalo:{" "}
                      <a
                        href={zalo.zaloHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {zalo.digits}
                      </a>
                      .
                    </>
                  ) : (
                    <>
                      Sau khi đăng ký, thông tin tài khoản sẽ được gửi qua Gmail{" "}
                      (<strong>{displayBuyerEmail || "bạn đã nhập"}</strong>). Nếu
                      chưa thấy thư trong Hộp thư đến, hãy kiểm tra mục{" "}
                      <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’
                      để lần sau thư vào đúng hộp thư đến. Không nhận được thư,
                      nhắn Zalo hỗ trợ:{" "}
                      <a
                        href={zalo.zaloHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {zalo.digits}
                      </a>
                      . Hệ thống đã tự đăng nhập sẵn — ở bước tiếp theo bạn chỉ
                      cần đổi mật khẩu cá nhân mới là vào làm bài ngay.
                    </>
                  )}
                </p>
              </div>

              <a
                href="/account/password?force=1"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
              >
                <KeyRound className="h-4 w-4" />
                <span>Đổi mật khẩu &amp; Vào lớp học ngay →</span>
              </a>
            </div>
          ) : props.order.autoSignedIn ? (
            <div className="space-y-2.5">
              <p className="text-[11px] leading-relaxed text-emerald-900/90">
                Tài khoản{" "}
                {linkedUsername ? (
                  <strong className="font-mono">{linkedUsername}</strong>
                ) : (
                  "của bạn"
                )}{" "}
                đã được mở quyền vào lớp {props.order.classCode}. Sau khi đăng
                ký, thông tin tài khoản sẽ được gửi qua Gmail. Nếu chưa thấy thư
                trong Hộp thư đến, hãy kiểm tra mục{" "}
                <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’ để lần
                sau thư vào đúng hộp thư đến. Không nhận được thư, nhắn Zalo hỗ
                trợ:{" "}
                <a
                  href={zalo.zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  {zalo.digits}
                </a>
                .
              </p>
              <a
                href="/student"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
              >
                <span>Vào học &amp; Làm bài ngay →</span>
              </a>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-[11px] leading-relaxed text-emerald-900/90">
                Tài khoản sẵn có
                {linkedUsername ? (
                  <>
                    {" "}
                    (<strong className="font-mono">{linkedUsername}</strong>)
                  </>
                ) : null}{" "}
                đã được mở lớp {props.order.classCode} miễn phí. Sau khi đăng
                ký, thông tin tài khoản sẽ được gửi qua Gmail. Nếu chưa thấy thư
                trong Hộp thư đến, hãy kiểm tra mục{" "}
                <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’ để lần
                sau thư vào đúng hộp thư đến. Không nhận được thư, nhắn Zalo hỗ
                trợ:{" "}
                <a
                  href={zalo.zaloHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  {zalo.digits}
                </a>
                .
              </p>
              <a
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
              >
                <span>Đăng nhập &amp; Vào lớp ngay →</span>
              </a>
            </div>
          )}
        </div>
      );
    }

    if (
      isFreeOrder &&
      !hasLinkedStudent &&
      props.order.accountIssuanceBlockedReason
    ) {
      return (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-2 text-xs text-amber-950">
          <div className="font-extrabold text-sm">
            Không thể gửi yêu cầu vào lớp miễn phí {props.order.classCode}
          </div>
          <p>{props.order.accountIssuanceBlockedReason}</p>
        </div>
      );
    }

    if (claimSuccess) {
      return (
        <div
          data-testid="order-account-issued"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 space-y-4 text-emerald-950"
        >
          <div className="flex items-center gap-2 font-extrabold text-base">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
            <span>
              {claimSuccess.tempPassword
                ? "Đã tạo tài khoản ngẫu nhiên & mở lớp thành công!"
                : claimSuccess.message || "Tài khoản đã kích hoạt & vào lớp thành công!"}
            </span>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Tên đăng nhập:{" "}
                <strong className="font-mono text-sm text-blue-700">
                  {claimSuccess.username}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyText(claimSuccess.username, "user")}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-blue-50"
              >
                {copiedCred === "user" ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>Copy</span>
              </button>
            </div>

            {claimSuccess.tempPassword && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <span className="text-slate-600">
                  Mật khẩu tạm:{" "}
                  <strong className="font-mono text-sm text-rose-700">
                    {claimSuccess.tempPassword}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(claimSuccess.tempPassword || "", "pass")
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-blue-50"
                >
                  {copiedCred === "pass" ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
            )}

            <div className="border-t border-slate-100 pt-2 text-slate-700">
              Học phần đã mở:{" "}
              <strong>{claimSuccess.enrolledClassCodes.join(", ")}</strong>
            </div>
            <p className="border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-600">
              Sau khi đăng ký, thông tin tài khoản sẽ được gửi qua Gmail. Nếu
              chưa thấy thư trong Hộp thư đến, hãy kiểm tra mục{" "}
              <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’ để lần
              sau thư vào đúng hộp thư đến. Không nhận được thư, nhắn Zalo hỗ
              trợ:{" "}
              <a
                href={zalo.zaloHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-700 hover:underline"
              >
                {zalo.digits}
              </a>
              .
            </p>
          </div>

          {claimSuccess.mustChangePassword && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Hãy lưu lại tên đăng nhập &amp; mật khẩu tạm ở trên! Hệ thống đã tự đăng nhập giúp bạn — ở bước tiếp theo, bạn <strong>bắt buộc phải đổi mật khẩu cá nhân mới</strong> trước khi vào làm bài.
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <a
              href={claimSuccess.redirectTo}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
            >
              <KeyRound className="h-4 w-4" />
              <span>
                {claimSuccess.mustChangePassword
                  ? "Đổi mật khẩu mới & Vào lớp học →"
                  : "Vào học & Làm bài ngay →"}
              </span>
            </a>
          </div>
        </div>
      );
    }

    if (hasLinkedStudent) {
      return (
        <div
          data-testid="order-fulfilled-banner"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 space-y-3 text-emerald-950"
        >
          <div className="flex items-center gap-2 font-extrabold text-base">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
            <span>Thanh toán thành công — Đã tự động mở gói!</span>
          </div>
          <p className="text-xs leading-relaxed">
            Đơn <strong className="font-mono">{props.order.orderCode}</strong> đã được xác nhận tự động
            {linkedUsername ? (
              <>
                {" "}
                cho tài khoản <strong className="font-mono">{linkedUsername}</strong>
              </>
            ) : null}
            .
            {props.order.orderType === "EXTRA_ATTEMPTS"
              ? " Đã cộng thêm +3 lượt làm bài vào đề kiểm tra này."
              : ` Đã mở quyền học phần ${props.order.classCode}${
                  props.order.extraClassCode ? ` & ${props.order.extraClassCode}` : ""
                } (Thường ${STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài · Premium ${PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài).`}
          </p>
          <p className="text-[11px] leading-relaxed text-emerald-900/90">
            Sau khi đăng ký, thông tin tài khoản sẽ được gửi qua Gmail. Nếu chưa
            thấy thư trong Hộp thư đến, hãy kiểm tra mục{" "}
            <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’ để lần sau
            thư vào đúng hộp thư đến. Không nhận được thư, nhắn Zalo hỗ trợ:{" "}
            <a
              href={zalo.zaloHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline"
            >
              {zalo.digits}
            </a>
            .
          </p>
          {props.order.orderType !== "EXTRA_ATTEMPTS" && (
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href="/student"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <span>Vào trang Sinh viên học ngay →</span>
              </a>
            </div>
          )}
        </div>
      );
    }

    // Khách CHƯA đăng nhập & đơn đã CONFIRMED: chọn Tự tạo tài khoản HOẶC Tạo random
    return (
      <div
        data-testid="order-claim-account-panel"
        className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-5 space-y-4 text-slate-900"
      >
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-extrabold text-base text-emerald-950">
              Thanh toán đơn {props.order.orderCode} thành công!
            </div>
            <p className="text-xs text-emerald-900 mt-0.5">
              Bước cuối cùng: Điền thông tin người học và chọn <strong>Tự tạo tài khoản</strong> hoặc <strong>Tạo tài khoản ngẫu nhiên</strong> để nhận lớp{" "}
              <strong>
                {props.order.classCode}
                {props.order.extraClassCode ? ` + ${props.order.extraClassCode}` : ""}
              </strong>{" "}
              ngay lập tức.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Họ và tên của bạn *
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={claimName}
              onChange={(e) => setClaimName(e.target.value)}
              placeholder="VD: Nguyễn Văn A"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Email (Gmail) hoặc SĐT Zalo nhận tài khoản *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={claimContact}
              onChange={(e) => setClaimContact(e.target.value)}
              placeholder="VD: nguyenvana@gmail.com hoặc 0912345678"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* 2 nút chọn chế độ rõ ràng */}
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setClaimMode("CUSTOM");
            }}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
              claimMode === "CUSTOM"
                ? "border-blue-600 bg-blue-50 text-blue-950 font-bold shadow-xs"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <UserPlus className="h-4 w-4 text-blue-700 shrink-0" />
            <div>
              <div>Tự tạo hoặc Gắn tài khoản riêng</div>
              <div className="text-[11px] font-normal text-slate-500">
                Tạo TK mới hoặc gắn đơn vào MSV đã có
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setClaimMode("RANDOM");
            }}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
              claimMode === "RANDOM"
                ? "border-emerald-600 bg-white text-emerald-950 font-bold shadow-xs ring-1 ring-emerald-500"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Shuffle className="h-4 w-4 text-emerald-700 shrink-0" />
            <div>
              <div>Tự tạo tài khoản ngẫu nhiên</div>
              <div className="text-[11px] font-normal text-slate-500">
                Cấp nhanh 1 chạm · Bắt đổi mật khẩu khi đăng nhập
              </div>
            </div>
          </button>
        </div>

        {claimMode === "CUSTOM" ? (
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              void handleClaimAccount("CUSTOM");
            }}
            className="rounded-xl border border-blue-200 bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setCustomFlow("NEW");
                }}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  customFlow === "NEW"
                    ? "bg-white text-blue-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Chưa có TK — Tạo tài khoản mới
              </button>
              <button
                type="button"
                data-testid="claim-existing-account-tab"
                onClick={() => {
                  setCustomFlow("EXISTING");
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  customFlow === "EXISTING"
                    ? "bg-white text-emerald-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Đã có tài khoản — Gắn đơn vào MSV</span>
              </button>
            </div>

            <div
              className={`grid gap-3 ${
                customFlow === "EXISTING" ? "sm:grid-cols-2" : "sm:grid-cols-3"
              }`}
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  MSV *
                </label>
                <input
                  type="text"
                  name={customFlow === "EXISTING" ? "existing_username" : "new_username"}
                  autoComplete={customFlow === "EXISTING" ? "username" : "off"}
                  maxLength={30}
                  value={claimUsername}
                  onChange={(e) => setClaimUsername(e.target.value)}
                  placeholder="VD: 23548xxxxx"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {customFlow === "EXISTING"
                    ? "Mật khẩu tài khoản hiện tại *"
                    : "Mật khẩu mới * (từ 8 ký tự, chữ & số)"}
                </label>
                <div className="relative">
                  <input
                    type={showClaimPw ? "text" : "password"}
                    name={customFlow === "EXISTING" ? "existing_password" : "new_password"}
                    autoComplete={
                      customFlow === "EXISTING" ? "current-password" : "new-password"
                    }
                    maxLength={100}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-8 text-xs outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowClaimPw((v) => !v)}
                    aria-label={showClaimPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showClaimPw ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              {customFlow === "NEW" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nhập lại mật khẩu *
                  </label>
                  <div className="relative">
                    <input
                      type={showClaimConfirmPw ? "text" : "password"}
                      name="confirm_new_password"
                      autoComplete="new-password"
                      maxLength={100}
                      value={claimConfirmPassword}
                      onChange={(e) => setClaimConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-8 text-xs outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowClaimConfirmPw((v) => !v)}
                      aria-label={
                        showClaimConfirmPw
                          ? "Ẩn mật khẩu xác nhận"
                          : "Hiện mật khẩu xác nhận"
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showClaimConfirmPw ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {claimErr && (
              <div
                role="alert"
                data-testid="claim-account-error"
                className="flex items-start justify-between gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{claimErr}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setClaimErr("")}
                  aria-label="Đóng thông báo lỗi"
                  className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {IS_TURNSTILE_CLIENT_ENABLED && (
                <div className="w-full">
                  <TurnstileWidget
                    onTokenChange={setClaimTurnstileToken}
                    resetSignal={claimTurnstileReset}
                  />
                </div>
              )}
              <span className="text-[11px] text-slate-500">
                {customFlow === "EXISTING"
                  ? "Nhập đúng MSV và mật khẩu đang dùng để gắn đơn này (kể cả nếu tài khoản đã ở trong lớp và cần gia hạn)."
                  : "Hệ thống tự nhận diện nếu MSV này đã có tài khoản trước đó."}
              </span>
              <button
                type="submit"
                disabled={claimBusy}
                data-testid="claim-custom-account-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {claimBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : customFlow === "EXISTING" ? (
                  <UserCheck className="h-3.5 w-3.5" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                <span>
                  {customFlow === "EXISTING"
                    ? "Gắn đơn vào tài khoản & Vào lớp"
                    : "Tạo tài khoản & Vào lớp ngay"}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              Hệ thống sẽ tự động sinh <strong>Tên đăng nhập ngẫu nhiên</strong> +{" "}
              <strong>Mật khẩu tạm bảo mật</strong>, mở lớp ngay lập tức và{" "}
              <strong>bắt buộc bạn đổi sang mật khẩu cá nhân mới</strong> ngay khi đăng nhập lần đầu.
            </p>
            {claimErr && (
              <div
                role="alert"
                data-testid="claim-account-error"
                className="flex items-start justify-between gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{claimErr}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setClaimErr("")}
                  aria-label="Đóng thông báo lỗi"
                  className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <button
              type="button"
              disabled={claimBusy}
              onClick={() => void handleClaimAccount("RANDOM")}
              data-testid="claim-random-account-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {claimBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Shuffle className="h-3.5 w-3.5" />
              )}
              <span>Tự tạo tài khoản ngẫu nhiên &amp; Vào lớp</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // BƯỚC 2: ĐANG CHỜ THANH TOÁN QR + TẢI BILL + XÁC NHẬN ĐÃ CHUYỂN KHOẢN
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
                <span className="mt-0.5 block">
                  <BatchDeadlineCountdown
                    endsAt={props.order.batchEndsAt}
                    prefix="Hạn đợt: "
                  />
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void checkOrderStatusOnce(true)}
            disabled={manualChecking}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${manualChecking ? "animate-spin" : ""}`} />
            <span>{manualChecking ? "Đang kiểm tra..." : "Kiểm tra tự động"}</span>
          </button>
        </div>

        {manualCheckNotice && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950">
            {manualCheckNotice}
          </div>
        )}

        <div
          data-testid="checkout-buyer-summary"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
        >
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Thông tin khách hàng đã ghi nhận
          </div>
          <BuyerContactBadges
            buyerName={displayBuyerName}
            buyerContact={displayBuyerContact || props.order.buyerContact}
            buyerPhone={displayBuyerPhone}
            buyerEmail={displayBuyerEmail}
            maskedContact={displayMaskedContact}
            studentCode={props.order.studentCode}
            showZaloLink={false}
            compact
          />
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
                <div className="relative h-44 w-44 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center">
                  {qrImgState === "loading" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-50 text-[11px] font-medium text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                      <span>Đang tải mã QR...</span>
                    </div>
                  )}
                  {qrImgState === "error" ? (
                    <div className="p-3 text-center text-[11px] text-rose-700">
                      Không tải được ảnh QR tự động. Vui lòng chuyển khoản theo STK bên dưới.
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={props.order.vietQrUrl}
                      alt={`QR chuyển khoản ${props.order.orderCode}`}
                      onLoad={() => setLoadedQrUrl(props.order.vietQrUrl || null)}
                      onError={() => setErrorQrUrl(props.order.vietQrUrl || null)}
                      className="h-44 w-44 object-contain"
                    />
                  )}
                </div>
                {props.order.vietQrConfig && (
                  <div className="text-[11px] text-center text-slate-600">
                    {props.order.vietQrConfig.bankCode} · STK:{" "}
                    <strong className="font-mono">
                      {props.order.vietQrConfig.accountNumber}
                    </strong>{" "}
                    · {props.order.vietQrConfig.accountName}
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
                onClick={() => void handleCopyText(props.order.orderCode, "code")}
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
            <p className="text-[11px] leading-relaxed text-slate-500">
              Nhập đúng mã đơn &amp; đúng số tiền — hệ thống tự mở khóa sau ~5 giây và cho phép tạo/nhận tài khoản ngay tại đây. Sau khi đăng ký, thông tin tài khoản sẽ được gửi qua Gmail. Nếu chưa thấy thư trong Hộp thư đến, hãy kiểm tra mục <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’ để lần sau thư vào đúng hộp thư đến. Không nhận được thư, nhắn Zalo hỗ trợ:{" "}
              <a
                href={zalo.zaloHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-700 hover:underline"
              >
                {zalo.digits}
              </a>
              .
            </p>
          </div>

          {/* CỘT 2: UPLOAD BILL NHANH + CSKH (hiện thêm MoMo nếu được cấu hình) */}
          <div
            className={`rounded-xl border ${
              props.order.momoAvailable ? "border-pink-200" : "border-slate-200"
            } bg-white p-3.5 space-y-3 flex flex-col justify-between`}
          >
            <div className="space-y-3">
              {props.order.momoAvailable && (
                <div className="space-y-2 border-b border-slate-100 pb-3">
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
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled={momoLoading}
                        onClick={() => void handleCreateMomo()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#A50064] px-3 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        {momoLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Lấy mã QR / Link MoMo</span>
                      </button>
                      {momoError && (
                        <p className="text-[11px] text-rose-700">{momoError}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Đính kèm ảnh bill nhanh */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                    <ImagePlus className="h-3.5 w-3.5 text-blue-700" />
                    <span>Ảnh bill chuyển khoản</span>
                  </span>
                  {hasBill && billUrl && (
                    <a
                      href={billUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-emerald-700 hover:underline"
                    >
                      Xem ảnh đã tải ✓
                    </a>
                  )}
                </div>
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 px-3 py-2 text-[11px] font-semibold text-blue-800 hover:bg-blue-50">
                  {transferBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {hasBill
                      ? "Tải lại ảnh bill khác (PNG/JPG/WebP)"
                      : "Thêm ảnh bill cho giảng viên xem (tối đa 5MB)"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleQuickUploadBillOnly(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-2 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                Cần hỗ trợ / duyệt tay? Gửi mã đơn qua CSKH:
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

        {/* Form điền thông tin & Nút "Em đã chuyển khoản" nằm SAU bước hiện QR */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-slate-800">
                {paymentConfirmed
                  ? "✓ Bạn đã gửi xác nhận chuyển khoản — Giảng viên đã nhận thông tin."
                  : "Đã quét QR chuyển khoản xong nhưng sau 15 giây chưa tự mở?"}
              </div>
              {!transferBuyerContact.trim() && !paymentConfirmed && (
                <div className="text-[11px] text-amber-800">
                  Chưa có Email/SĐT liên hệ — bấm nút bên phải nếu muốn lưu thông tin để nhận Gmail biên nhận và khôi phục đơn trên máy khác.
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowManualTransfer((v) => !v)}
              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100"
            >
              {showManualTransfer
                ? "Thu gọn"
                : "Điền thông tin & Xác nhận đã chuyển khoản"}
            </button>
          </div>

          {transferMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              {transferMsg}
            </div>
          )}
          {transferErr && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
              {transferErr}
            </div>
          )}

          {showManualTransfer && (
            <form onSubmit={handleReportTransferSubmit} className="space-y-3 pt-1">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Họ và tên người mua *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={transferBuyerName}
                    onChange={(e) => setTransferBuyerName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    SĐT / Zalo hoặc Email liên hệ *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={transferBuyerContact}
                    onChange={(e) => setTransferBuyerContact(e.target.value)}
                    placeholder="Số Zalo hoặc Gmail của bạn"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Mã sinh viên (nếu đã có tài khoản)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={transferStudentCode}
                    onChange={(e) => setTransferStudentCode(e.target.value)}
                    placeholder="VD: 23548xxxxx"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Ảnh bill chuyển khoản (nếu chưa tải ở trên)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => setSelectedBillFile(e.target.files?.[0] ?? null)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]"
                  />
                </div>
              </div>
              <div>
                <input
                  type="text"
                  maxLength={400}
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="VD: Nhóm 2, ca sáng"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={transferBusy}
                  data-testid="confirm-transfer-after-qr-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {transferBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Em đã chuyển khoản cho lớp {props.order.classCode}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
