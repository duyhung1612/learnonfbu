"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { MaterialKind } from "@prisma/client";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  BookOpenCheck,
  Clock,
  Crown,
  FileText,
  Film,
  FolderOpen,
  GraduationCap,
  Headphones,
  Info,
  Loader2,
  Lock,
  LogIn,
  MessageCircle,
  Presentation,
  Search,
  ShoppingBag,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import {
  formatBuyerContact,
  formatMaterialPriceVnd,
  getSectionTypeViLabel,
  isFreeMaterialPrice,
  LEGACY_PENDING_CONTACT_TEXT,
  MATERIAL_KIND_META,
  normalizeBuyerNameInput,
  normalizeVietnamPhoneInput,
  parseBuyerContact,
  PLACEHOLDER_BUYER_NAME_TEXT,
  resolveClassMaterialPrice,
  type PublicClassShowcaseItem,
  validateBuyerEmailField,
  validateBuyerNameField,
  validateBuyerPhoneField,
} from "@/lib/class-materials";
import {
  buildClassPurchaseChatTemplate,
  resolveMessengerChatHref,
  resolveZaloChatHref,
} from "@/lib/cskh";
import { getRevealModeMeta } from "@/lib/exam-meta";
import { extractUnitFromExamTitle } from "@/lib/student-skill-nav";
import type { HomeActiveBatchSummary } from "@/lib/home-public-data";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { AnimatedModal } from "./MotionPrimitives";
import { BatchDeadlineCountdown } from "./BatchDeadlineCountdown";
import { ThemedClassCard } from "./ThemedClassCard";
import type { ClassCardThemeConfig } from "@/lib/class-card-theme";
import type { CheckoutOrderPayload } from "./OrderCheckoutPanel";
import { IS_TURNSTILE_CLIENT_ENABLED } from "./TurnstileWidget";

const LazyOrderCheckoutPanel = dynamic(
  () =>
    import("./OrderCheckoutPanel").then((mod) => ({
      default: mod.OrderCheckoutPanel,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-8 text-xs font-semibold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
        <span>Đang mở khung thanh toán...</span>
      </div>
    ),
  }
);

const LazyTurnstileWidget = dynamic(
  () =>
    import("./TurnstileWidget").then((mod) => ({
      default: mod.TurnstileWidget,
    })),
  { ssr: false }
);
import { useToast } from "./ToastProvider";
import {
  clearOpenCheckoutSessionOrder,
  clearSavedPendingOrderStorage,
  readOpenCheckoutSessionOrder,
  readSavedPendingOrder,
  resolvePendingOrderOwnerKey,
  setOpenCheckoutSessionOrder,
  writeSavedPendingOrder,
} from "@/lib/pending-order-storage";

export interface PrefillBuyerInfo {
  username?: string;
  fullName: string;
  studentCode: string;
  email?: string | null;
}

type CreatedOrderInfo = CheckoutOrderPayload;

export interface HomeClassesSupportContact {
  messengerUrl?: string | null;
  zaloPhone?: string | null;
  bankInfo?: string | null;
}

function renderMaterialIcon(kind: MaterialKind, className: string) {
  switch (kind) {
    case "DOCUMENT":
      return <FileText className={className} />;
    case "SLIDE":
      return <Presentation className={className} />;
    case "AUDIO":
      return <Headphones className={className} />;
    case "VIDEO":
      return <Film className={className} />;
    case "PRACTICE_PACK":
      return <BookOpenCheck className={className} />;
    case "OTHER":
    default:
      return <FolderOpen className={className} />;
  }
}

export function HomeClassesSection({
  classes,
  activeBatch,
  globalCardTheme = null,
  enrolledClassIds = [],
  pendingClassIds = [],
  expiredClassIds = [],
  managedClassIds = [],
  viewerRole = null,
  prefillBuyer = null,
  supportContact,
  sectionTitle = "Các lớp học & Tài liệu bên trong từng lớp",
  sectionSubtitle = "Bấm vào từng lớp để xem tài liệu, đề ôn và đăng ký vào lớp.",
}: {
  classes: PublicClassShowcaseItem[];
  activeBatch?: HomeActiveBatchSummary;
  globalCardTheme?: ClassCardThemeConfig | null;
  enrolledClassIds?: string[];
  pendingClassIds?: string[];
  expiredClassIds?: string[];
  managedClassIds?: string[];
  viewerRole?: "ADMIN" | "TEACHER" | "STUDENT" | null;
  prefillBuyer?: PrefillBuyerInfo | null;
  supportContact?: HomeClassesSupportContact;
  sectionTitle?: string;
  sectionSubtitle?: string;
}) {
  const enrolledClassIdSet = new Set(enrolledClassIds);
  const pendingClassIdSet = new Set(pendingClassIds);
  const expiredClassIdSet = new Set(expiredClassIds);
  const managedClassIdSet = new Set(managedClassIds);
  const isTeacherViewer = viewerRole === "TEACHER";
  const isAdminViewer = viewerRole === "ADMIN";
  const isStaffViewer = isTeacherViewer || isAdminViewer;
  const { showToast } = useToast();
  const [selectedClass, setSelectedClass] =
    useState<PublicClassShowcaseItem | null>(null);
  const [modalView, setModalView] = useState<
    "inspect" | "purchase" | "success" | "login_required"
  >("inspect");
  const [loginPromptExam, setLoginPromptExam] = useState<
    PublicClassShowcaseItem["examPreviews"][number] | null
  >(null);

  const [guestBuyerName, setGuestBuyerName] = useState("");
  const [guestBuyerPhone, setGuestBuyerPhone] = useState("");
  const [guestBuyerEmail, setGuestBuyerEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    buyerName?: string;
    buyerPhone?: string;
    buyerEmail?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [duplicateNotice, setDuplicateNotice] = useState<{
    duplicateType: "ALREADY_ENROLLED" | "PENDING_ORDER";
    message: string;
    existingOrderCode?: string | null;
    isLoggedIn?: boolean;
    contactForRecover?: string;
  } | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderInfo | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [savedOrderState, setSavedOrderState] = useState<{
    ownerKey: string;
    order: CreatedOrderInfo;
  } | null>(null);
  const [showRecoverBox, setShowRecoverBox] = useState(false);
  const [recoverOrderCode, setRecoverOrderCode] = useState("");
  const [recoverContact, setRecoverContact] = useState("");
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [recoverErr, setRecoverErr] = useState("");

  const messenger = resolveMessengerChatHref(supportContact?.messengerUrl);
  const zalo = resolveZaloChatHref(supportContact?.zaloPhone);
  const currentOwnerKey = resolvePendingOrderOwnerKey(prefillBuyer);

  const singleDefaultPrice = activeBatch?.singleModulePrice ?? 20000;
  const selectedClassPrice = selectedClass
    ? resolveClassMaterialPrice(selectedClass.materialPrice, singleDefaultPrice)
    : singleDefaultPrice;
  const isSelectedClassFree =
    Boolean(selectedClass) && isFreeMaterialPrice(selectedClassPrice);
  const isSelectedClassEnrolled = Boolean(
    selectedClass && enrolledClassIdSet.has(selectedClass.id)
  );
  const isSelectedClassPending = Boolean(
    selectedClass &&
      !isSelectedClassEnrolled &&
      pendingClassIdSet.has(selectedClass.id)
  );
  const isSelectedClassExpired = Boolean(
    selectedClass &&
      !isSelectedClassEnrolled &&
      !isSelectedClassPending &&
      expiredClassIdSet.has(selectedClass.id)
  );
  const isSelectedClassManaged = Boolean(
    selectedClass && isTeacherViewer && managedClassIdSet.has(selectedClass.id)
  );
  const selectedClassStaffHref = selectedClass
    ? `/teacher/classes?classId=${encodeURIComponent(selectedClass.id)}`
    : "/teacher/classes";

  const visibleSavedOrder =
    currentOwnerKey && savedOrderState?.ownerKey === currentOwnerKey
      ? savedOrderState.order
      : null;

  useEffect(() => {
    if (!currentOwnerKey) {
      return;
    }
    let cancelled = false;
    const orderCandidate =
      readSavedPendingOrder<CreatedOrderInfo>(currentOwnerKey);
    if (!orderCandidate) {
      return;
    }
    const qs = new URLSearchParams({
      orderCode: orderCandidate.orderCode,
      token: orderCandidate.statusToken || "",
    });
    void fetch(`/api/public/material-orders/status?${qs.toString()}`)
      .then(async (res) => {
        if (cancelled) return;
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.status || data.status === "CANCELLED") {
          clearSavedPendingOrderStorage();
          setSavedOrderState(null);
          return;
        }
        if (data.status === "CONFIRMED" && data.hasLinkedStudent) {
          clearSavedPendingOrderStorage();
          setSavedOrderState(null);
          return;
        }
        const mergedContact =
          data.buyerContact && data.buyerContact !== LEGACY_PENDING_CONTACT_TEXT
            ? data.buyerContact
            : orderCandidate.buyerContact || null;
        const parsedMerged = parseBuyerContact(mergedContact);
        const refreshedOrder: CreatedOrderInfo = {
          ...orderCandidate,
          status: data.status,
          approvalStatus: data.approvalStatus ?? orderCandidate.approvalStatus ?? null,
          rejectionReason: data.rejectionReason ?? orderCandidate.rejectionReason ?? null,
          paymentConfirmed: Boolean(data.paymentConfirmed),
          hasLinkedStudent: Boolean(data.hasLinkedStudent),
          hasBill: Boolean(data.hasBill),
          billUrl: data.billUrl ?? orderCandidate.billUrl ?? null,
          buyerName:
            data.buyerName && data.buyerName !== PLACEHOLDER_BUYER_NAME_TEXT
              ? data.buyerName
              : orderCandidate.buyerName,
          buyerContact: mergedContact,
          buyerPhone:
            data.buyerPhone ?? orderCandidate.buyerPhone ?? parsedMerged.phone,
          buyerEmail:
            data.buyerEmail ?? orderCandidate.buyerEmail ?? parsedMerged.email,
          maskedContact: data.maskedContact ?? orderCandidate.maskedContact ?? null,
        };
        writeSavedPendingOrder(currentOwnerKey, refreshedOrder);
        setSavedOrderState({
          ownerKey: currentOwnerKey,
          order: refreshedOrder,
        });
        if (readOpenCheckoutSessionOrder() === refreshedOrder.orderCode) {
          const matchedClass =
            classes.find((c) => c.code === refreshedOrder.classCode) ||
            classes[0] ||
            null;
          if (matchedClass) {
            setSelectedClass(matchedClass);
            setCreatedOrder(refreshedOrder);
            setFormError("");
            setModalView("success");
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentOwnerKey, classes]);

  function clearSavedGuestOrder() {
    setSavedOrderState(null);
    clearSavedPendingOrderStorage();
  }

  function resumeSavedOrder(orderToResume: CreatedOrderInfo) {
    const matchedClass =
      classes.find((c) => c.code === orderToResume.classCode) || classes[0] || null;
    if (!matchedClass) return;
    setOpenCheckoutSessionOrder(orderToResume.orderCode);
    setSelectedClass(matchedClass);
    setCreatedOrder(orderToResume);
    setFormError("");
    setFieldErrors({});
    setModalView("success");
  }

  async function handleRecoverOrderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (recoverBusy) return;
    setRecoverErr("");
    setRecoverBusy(true);
    try {
      const res = await fetch("/api/public/material-orders/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: recoverOrderCode.trim(),
          buyerContact: recoverContact.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setRecoverErr(
          data?.error || "Không tìm thấy đơn hàng hoặc thông tin liên hệ chưa khớp."
        );
        return;
      }
      const parsedRecovered = parseBuyerContact(data.order?.buyerContact);
      const recoveredOrder: CreatedOrderInfo = {
        ...data.order,
        buyerPhone: data.order?.buyerPhone ?? parsedRecovered.phone,
        buyerEmail: data.order?.buyerEmail ?? parsedRecovered.email,
        vietQrUrl: data.vietQrUrl,
        vietQrConfig: data.vietQrConfig,
        momoAvailable: data.momoAvailable,
        statusToken: data.statusToken,
      };
      if (currentOwnerKey) {
        writeSavedPendingOrder(currentOwnerKey, recoveredOrder);
        setSavedOrderState({
          ownerKey: currentOwnerKey,
          order: recoveredOrder,
        });
      }
      setShowRecoverBox(false);
      setRecoverOrderCode("");
      setRecoverContact("");
      resumeSavedOrder(recoveredOrder);
    } catch {
      setRecoverErr("Lỗi kết nối máy chủ khi tra cứu đơn.");
    } finally {
      setRecoverBusy(false);
    }
  }

  function applyPrefillBuyerFields() {
    const saved = visibleSavedOrder;
    const savedParsed = parseBuyerContact(saved?.buyerContact);
    const savedName =
      saved?.buyerName && saved.buyerName !== PLACEHOLDER_BUYER_NAME_TEXT
        ? saved.buyerName
        : "";
    setGuestBuyerName(prefillBuyer?.fullName ?? savedName);
    setGuestBuyerPhone(saved?.buyerPhone ?? savedParsed.phone ?? "");
    setGuestBuyerEmail(
      prefillBuyer?.email ?? saved?.buyerEmail ?? savedParsed.email ?? ""
    );
    setFieldErrors({});
  }

  function openClassInspect(cls: PublicClassShowcaseItem) {
    clearOpenCheckoutSessionOrder();
    setSelectedClass(cls);
    setModalView("inspect");
    setFormError("");
    setDuplicateNotice(null);
    setCreatedOrder(null);
    applyPrefillBuyerFields();
  }

  function openDirectBuy(cls: PublicClassShowcaseItem) {
    clearOpenCheckoutSessionOrder();
    setSelectedClass(cls);
    setFormError("");
    setDuplicateNotice(null);
    setCreatedOrder(null);
    applyPrefillBuyerFields();
    setModalView("purchase");
  }

  function closeModal() {
    if (submitting) return;
    clearOpenCheckoutSessionOrder();
    setSelectedClass(null);
    setModalView("inspect");
    setLoginPromptExam(null);
    setFormError("");
    setDuplicateNotice(null);
    setFieldErrors({});
  }

  function openPurchaseForm() {
    setFormError("");
    setDuplicateNotice(null);
    applyPrefillBuyerFields();
    setModalView("purchase");
  }

  async function handleCopyAndChat(kind: "messenger" | "zalo", overrideOrder?: CreatedOrderInfo | null) {
    if (!selectedClass) return;
    const text = buildClassPurchaseChatTemplate({
      classCode: overrideOrder?.classCode || selectedClass.code,
      className: overrideOrder?.className || selectedClass.name,
      price: overrideOrder?.amountVnd ?? selectedClass.materialPrice,
      orderCode: overrideOrder?.orderCode ?? null,
      buyerName: overrideOrder?.buyerName || prefillBuyer?.fullName || "",
      studentCode: overrideOrder?.studentCode || prefillBuyer?.studentCode || "",
      paymentConfirmed: false,
    });
    try {
      await navigator.clipboard.writeText(text);
      showToast(
        kind === "messenger"
          ? "Đã copy sẵn nội dung mua lớp — hãy dán vào Messenger!"
          : `Đã copy sẵn nội dung mua lớp — hãy dán vào Zalo (${zalo.digits})!`,
        "ok"
      );
    } catch {
      // ignore
    }
    window.open(
      kind === "messenger" ? messenger.chatHref : zalo.zaloHref,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClass || submitting) return;

    const nextFieldErrors: {
      buyerName?: string;
      buyerPhone?: string;
      buyerEmail?: string;
    } = {};

    const cleanGuestName = normalizeBuyerNameInput(guestBuyerName);
    const cleanGuestPhone = normalizeVietnamPhoneInput(guestBuyerPhone);
    const cleanGuestEmail = guestBuyerEmail.trim().toLowerCase();

    const nameErr = validateBuyerNameField(cleanGuestName);
    if (nameErr) nextFieldErrors.buyerName = nameErr;

    const phoneErr = validateBuyerPhoneField(cleanGuestPhone);
    if (phoneErr) nextFieldErrors.buyerPhone = phoneErr;

    const emailErr = validateBuyerEmailField(cleanGuestEmail);
    if (emailErr) nextFieldErrors.buyerEmail = emailErr;

    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) {
      setFormError("Vui lòng kiểm tra lại thông tin liên hệ bên dưới trước khi tiếp tục.");
      return;
    }

    if (IS_TURNSTILE_CLIENT_ENABLED && !turnstileToken) {
      setFormError("Vui lòng hoàn tất xác minh bảo mật trước khi tiếp tục.");
      return;
    }

    setFormError("");
    setDuplicateNotice(null);
    setSubmitting(true);
    try {
      const combinedContact = formatBuyerContact({
        phone: cleanGuestPhone,
        email: cleanGuestEmail,
      });
      const res = await fetch("/api/public/material-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: selectedClass.id,
          orderType: "SINGLE_MODULE",
          extraClassId: null,
          paymentProvider: isSelectedClassFree ? "MANUAL" : "SEPAY_VIETQR",
          buyerName: cleanGuestName,
          buyerPhone: cleanGuestPhone,
          buyerEmail: cleanGuestEmail,
          buyerContact: combinedContact,
          studentCode: prefillBuyer?.studentCode || null,
          paymentConfirmed: isSelectedClassFree,
          turnstileToken,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (
          data?.field === "buyerName" ||
          data?.field === "buyerPhone" ||
          data?.field === "buyerEmail"
        ) {
          setFieldErrors((prev) => ({
            ...prev,
            [data.field]: data.error || "Thông tin không hợp lệ.",
          }));
        }
        if (
          data?.duplicateType === "ALREADY_ENROLLED" ||
          data?.duplicateType === "PENDING_ORDER"
        ) {
          setDuplicateNotice({
            duplicateType: data.duplicateType,
            message:
              data.error ||
              "Học phần này đã có đơn chờ thanh toán hoặc đã được mở lớp.",
            existingOrderCode: data.existingOrderCode ?? null,
            isLoggedIn: Boolean(data.isLoggedIn),
            contactForRecover: cleanGuestPhone || cleanGuestEmail || "",
          });
          setFormError("");
        } else {
          setDuplicateNotice(null);
          setFormError(
            data?.error ||
              (isSelectedClassFree
                ? "Không thể gửi yêu cầu vào lớp miễn phí. Vui lòng thử lại."
                : "Không thể tạo đơn và mã QR thanh toán. Vui lòng thử lại.")
          );
        }
        setTurnstileReset((k) => k + 1);
        return;
      }
      const nextCreatedOrder: CreatedOrderInfo = {
        ...data.order,
        buyerPhone: data.order?.buyerPhone ?? cleanGuestPhone,
        buyerEmail: data.order?.buyerEmail ?? cleanGuestEmail,
        vietQrUrl: data.vietQrUrl,
        vietQrConfig: data.vietQrConfig,
        momoAvailable: data.momoAvailable,
        statusToken: data.statusToken,
        isFreeEnrollment: Boolean(
          data.isFreeEnrollment || data.order?.isFreeEnrollment
        ),
        approvalStatus: data.order?.approvalStatus ?? null,
        rejectionReason: data.order?.rejectionReason ?? null,
        requiresApproval: Boolean(
          data.requiresApproval || data.order?.approvalStatus === "PENDING"
        ),
        accountCreated: Boolean(data.order?.accountCreated),
        credentialsEmailed: Boolean(data.order?.credentialsEmailed),
        autoSignedIn: Boolean(data.order?.autoSignedIn),
        accountIssuanceBlockedReason:
          data.order?.accountIssuanceBlockedReason ?? null,
      };
      setCreatedOrder(nextCreatedOrder);
      if (
        (nextCreatedOrder.status === "CONFIRMED" &&
          nextCreatedOrder.approvalStatus === "APPROVED" &&
          nextCreatedOrder.hasLinkedStudent) ||
        nextCreatedOrder.requiresApproval
      ) {
        clearOpenCheckoutSessionOrder();
      } else {
        setOpenCheckoutSessionOrder(nextCreatedOrder.orderCode);
        if (currentOwnerKey) {
          writeSavedPendingOrder(currentOwnerKey, nextCreatedOrder);
          setSavedOrderState({
            ownerKey: currentOwnerKey,
            order: nextCreatedOrder,
          });
        }
      }
      setTurnstileReset((k) => k + 1);
      setModalView("success");
    } catch {
      setFormError("Lỗi kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
      setTurnstileReset((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  }

  const readyClasses = classes.filter(
    (c) => c.materials.length > 0 || c.examPreviews.length > 0
  );

  // Sắp xếp đề theo thứ tự Unit tăng dần tự nhiên (Unit 1, Unit 2, ..., Unit 10)
  const sortExamPreviewsAscending = (
    items: PublicClassShowcaseItem["examPreviews"]
  ) =>
    [...items].sort((a, b) => {
      const ua = extractUnitFromExamTitle(a.title);
      const ub = extractUnitFromExamTitle(b.title);
      if (ua && ub && ua.unitNumber !== ub.unitNumber) {
        return ua.unitNumber - ub.unitNumber;
      }
      if (ua && !ub) return -1;
      if (!ua && ub) return 1;
      return a.title.localeCompare(b.title, "vi", {
        numeric: true,
        sensitivity: "base",
      });
    });

  return (
    <section
      id="classes-showcase"
      data-testid="home-classes-section"
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 space-y-6"
    >
      {/* Thanh tiếp tục đơn hàng chưa hoàn tất (hiện cho cả khách và người dùng đã đăng nhập) */}
      {visibleSavedOrder && (
        <div
          data-testid="resume-pending-order-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-2xs"
        >
          <div className="space-y-0.5">
            <div>
              Bạn đang có đơn hàng{" "}
              <strong className="font-mono text-blue-700">
                {visibleSavedOrder.orderCode}
              </strong>{" "}
              (Lớp <strong>{visibleSavedOrder.classCode}</strong>
              {visibleSavedOrder.extraClassCode
                ? ` + ${visibleSavedOrder.extraClassCode}`
                : ""}
              ) chưa hoàn tất bước thanh toán / nhận tài khoản.
            </div>
            {visibleSavedOrder.buyerName &&
              visibleSavedOrder.buyerName !== PLACEHOLDER_BUYER_NAME_TEXT && (
                <div className="text-[11px] text-amber-900/90">
                  Khách: <strong>{visibleSavedOrder.buyerName}</strong>
                  {visibleSavedOrder.buyerPhone
                    ? ` · SĐT: ${visibleSavedOrder.buyerPhone}`
                    : ""}
                  {visibleSavedOrder.buyerEmail
                    ? ` · Gmail: ${visibleSavedOrder.buyerEmail}`
                    : ""}
                </div>
              )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="resume-pending-order-btn"
              onClick={() => resumeSavedOrder(visibleSavedOrder)}
              className="rounded-xl bg-blue-700 px-3.5 py-1.5 font-bold text-white hover:bg-blue-800"
            >
              Mở lại đơn để thanh toán / nhận tài khoản →
            </button>
            <button
              type="button"
              onClick={clearSavedGuestOrder}
              className="rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      {/* MỤC DUY NHẤT GỘP LỚP HỌC PHẦN, TÀI LIỆU & ĐĂNG KÝ (không tải/vẽ trùng 2 lần) */}
      <div
        data-testid="home-modules-catalog"
        className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/60 via-white to-amber-50/40 p-4 sm:p-6 shadow-xs space-y-5"
      >
        <div className="space-y-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                {sectionTitle}
              </h2>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-500">
                {sectionSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <span className="rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-600">
                {readyClasses.length} lớp công khai
              </span>
              {readyClasses.some((c) => c.materialPurchaseEnabled) && (
                <button
                  type="button"
                  onClick={() => {
                    setShowRecoverBox((v) => !v);
                    setRecoverErr("");
                  }}
                  className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 shadow-2xs transition hover:bg-blue-50 sm:w-auto sm:py-1.5"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Tra cứu mã đơn FBU</span>
                </button>
              )}
            </div>
          </div>

          <div className="fbu-batch-summary-panel space-y-2.5 rounded-2xl border p-3 sm:p-3.5">
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
              <div className="fbu-batch-pill-free flex items-center gap-2.5 rounded-xl border px-3 py-2.5">
                <span className="fbu-batch-icon-free flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                  <BadgeCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="fbu-batch-tile-label text-[11px] font-semibold">
                    Học phí
                  </div>
                  <div className="truncate text-xs font-extrabold sm:text-[13px]">
                    Miễn phí
                  </div>
                </div>
              </div>

              <div className="fbu-batch-pill-std flex items-center gap-2.5 rounded-xl border px-3 py-2.5">
                <span className="fbu-batch-icon-std flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                  <BookOpenCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="fbu-batch-tile-label text-[11px] font-semibold">
                    Thường
                  </div>
                  <div className="text-xs font-extrabold leading-snug sm:text-[13px]">
                    {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS}{" "}
                    <span className="whitespace-nowrap">lượt/</span>
                    <wbr />
                    <span className="whitespace-nowrap">ngày/</span>
                    <wbr />
                    <span className="whitespace-nowrap">bài</span>
                  </div>
                </div>
              </div>

              <div className="fbu-batch-pill-premium flex items-center gap-2.5 rounded-xl border px-3 py-2.5">
                <span className="fbu-batch-icon-premium flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                  <Crown className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="fbu-batch-tile-label text-[11px] font-semibold">
                    Premium
                  </div>
                  <div className="text-xs font-extrabold leading-snug sm:text-[13px]">
                    {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS}{" "}
                    <span className="whitespace-nowrap">lượt/</span>
                    <wbr />
                    <span className="whitespace-nowrap">ngày/</span>
                    <wbr />
                    <span className="whitespace-nowrap">bài</span>
                  </div>
                </div>
              </div>

              <div className="fbu-batch-pill-nckh flex items-center gap-2.5 rounded-xl border px-3 py-2.5">
                <span className="fbu-batch-icon-nckh flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                  <GraduationCap className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="fbu-batch-tile-label text-[11px] font-semibold">
                    Riêng NCKH
                  </div>
                  <div className="text-xs font-extrabold leading-snug whitespace-nowrap sm:text-[13px]">
                    20.000đ
                  </div>
                </div>
              </div>
            </div>

            {activeBatch?.endsAt && (
              <div className="fbu-batch-deadline-bar rounded-xl border px-3 py-2 text-xs font-semibold">
                <BatchDeadlineCountdown
                  endsAt={activeBatch.endsAt}
                  prefix="Hết hạn: "
                  readableVi
                  hideTimeWhenMoreThanOneDay
                  layout="bar"
                />
              </div>
            )}
          </div>
        </div>

        {showRecoverBox && (
          <form
            onSubmit={handleRecoverOrderSubmit}
            className="rounded-2xl border border-blue-200 bg-white p-4 space-y-3"
          >
            <div className="text-xs font-bold text-slate-900">
              Mở lại đơn hàng đã tạo / đã thanh toán (trên thiết bị khác)
            </div>
            {recoverErr && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                {recoverErr}
              </div>
            )}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                type="text"
                required
                value={recoverOrderCode}
                onChange={(e) => setRecoverOrderCode(e.target.value)}
                placeholder="Mã đơn (VD: FBU1234A)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase outline-none focus:border-blue-600"
              />
              <input
                type="text"
                required
                value={recoverContact}
                onChange={(e) => setRecoverContact(e.target.value)}
                placeholder="SĐT hoặc email đã đăng ký"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={recoverBusy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {recoverBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                <span>Mở đơn &amp; Nhận tài khoản</span>
              </button>
            </div>
          </form>
        )}

        {readyClasses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            Hiện chưa có lớp học phần nào mở bài ôn tập công khai.
          </div>
        ) : (
          <>
          <div className="flex flex-wrap justify-center gap-4 sm:gap-5">
            {readyClasses.map((cls) => {
              const sortedPreviews = sortExamPreviewsAscending(cls.examPreviews);
              const totalItems = cls.materials.length + sortedPreviews.length;
              const previewTitles: Array<{
                id: string;
                title: string;
                coverImageUrl?: string;
              }> = [
                ...sortedPreviews.map((ex) => ({
                  id: `e-${ex.id}`,
                  title: ex.title,
                  coverImageUrl: ex.coverImageUrl,
                })),
                ...cls.materials.map((m) => ({
                  id: `m-${m.id}`,
                  title: m.title,
                })),
              ];
              const visiblePreviews = previewTitles.slice(0, 2);
              const resolvedCardPrice = resolveClassMaterialPrice(
                cls.materialPrice,
                singleDefaultPrice
              );
              const isFreeCard = isFreeMaterialPrice(resolvedCardPrice);
              const isEnrolledCard = enrolledClassIdSet.has(cls.id);
              const isPendingCard = !isEnrolledCard && pendingClassIdSet.has(cls.id);
              const isExpiredCard =
                !isEnrolledCard && !isPendingCard && expiredClassIdSet.has(cls.id);
              const isManagedByTeacher =
                isTeacherViewer && managedClassIdSet.has(cls.id);
              const staffClassHref = `/teacher/classes?classId=${encodeURIComponent(
                cls.id
              )}`;
              const canRegister = cls.materialPurchaseEnabled && totalItems > 0;

              const cardPriceLabel = isStaffViewer
                ? isManagedByTeacher
                  ? "Lớp phụ trách"
                  : canRegister
                  ? formatMaterialPriceVnd(resolvedCardPrice)
                  : cls.materialPurchaseEnabled
                  ? "Đang cập nhật"
                  : "Chỉ xem"
                : isEnrolledCard
                ? "Đã vào lớp"
                : isPendingCard
                ? "Chờ duyệt"
                : isExpiredCard
                ? "Hết hạn đợt"
                : canRegister
                ? formatMaterialPriceVnd(resolvedCardPrice)
                : cls.materialPurchaseEnabled
                ? "Đang cập nhật"
                : "Chỉ xem";

              return (
                <div
                  key={cls.id}
                  data-testid={`home-class-slot-${cls.code}`}
                  className="flex min-w-0 shrink-0 grow-0 basis-full md:basis-[calc((100%-1.25rem-1px)/2)] md:max-w-[calc((100%-1.25rem-1px)/2)] lg:basis-[calc((100%-2.5rem-1px)/3)] lg:max-w-[calc((100%-2.5rem-1px)/3)]"
                >
                <ThemedClassCard
                  cardTestId={`home-class-card-${cls.code}`}
                  primaryButtonTestId={
                    isStaffViewer
                      ? isManagedByTeacher
                        ? `module-enter-btn-${cls.code}`
                        : `module-manage-btn-${cls.code}`
                      : isEnrolledCard
                      ? `module-enter-btn-${cls.code}`
                      : isPendingCard
                      ? `module-pending-btn-${cls.code}`
                      : canRegister
                      ? `module-buy-btn-${cls.code}`
                      : undefined
                  }
                  primaryButtonLabel={
                    isStaffViewer
                      ? isManagedByTeacher
                        ? "Vào lớp"
                        : "Quản lý"
                      : isEnrolledCard
                      ? "Vào lớp"
                      : isPendingCard
                      ? "Chờ duyệt"
                      : isExpiredCard
                      ? "Gia hạn"
                      : undefined
                  }
                  primaryButtonHref={
                    isStaffViewer
                      ? staffClassHref
                      : isEnrolledCard
                      ? `/student/classes?classId=${encodeURIComponent(cls.id)}`
                      : undefined
                  }
                  primaryButtonVariant={
                    isStaffViewer || isEnrolledCard
                      ? "enrolled"
                      : isPendingCard
                      ? "pending"
                      : "default"
                  }
                  primaryDisabled={!isStaffViewer && isPendingCard}
                  classCode={cls.code}
                  className={cls.name}
                  isOpen={cls.isOpen}
                  priceLabel={cardPriceLabel}
                  isFree={Boolean(
                    (isStaffViewer && isManagedByTeacher) ||
                      isEnrolledCard ||
                      (!isStaffViewer &&
                        canRegister &&
                        isFreeCard &&
                        !isPendingCard &&
                        !isExpiredCard)
                  )}
                  examCount={sortedPreviews.length}
                  materialCount={cls.materials.length}
                  studentCount={cls.studentCount}
                  maxCapacity={cls.maxCapacity}
                  classTheme={cls.cardTheme}
                  globalTheme={globalCardTheme}
                  fallbackEndsAt={activeBatch?.endsAt}
                  variant={
                    isStaffViewer || isEnrolledCard || isPendingCard || canRegister
                      ? "sale_module"
                      : "class_resource"
                  }
                  previewItems={visiblePreviews}
                  extraPreviewCount={Math.max(
                    0,
                    totalItems - visiblePreviews.length
                  )}
                  onPrimaryAction={
                    !isStaffViewer && !isEnrolledCard && !isPendingCard && canRegister
                      ? () => openDirectBuy(cls)
                      : undefined
                  }
                  onInspectAction={() => openClassInspect(cls)}
                />
                </div>
              );
            })}
          </div>
          <p
            data-testid="home-class-headcount-note"
            className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
            <span>
              <strong className="text-slate-700">Lưu ý về sĩ số:</strong> Một học sinh có thể học nhiều lớp nên tổng sĩ số các lớp có thể lớn hơn tổng số học sinh.
            </span>
          </p>
          </>
        )}
      </div>

      <div>

      {/* Modal xem bên trong lớp (chỉ xem) & Mua tài liệu của lớp này */}
      <AnimatedModal
        open={Boolean(selectedClass)}
        onClose={closeModal}
        maxWidthClass="max-w-3xl"
        panelClassName="p-0 overflow-hidden flex flex-col"
      >
        {selectedClass && (
          <div className="flex max-h-[88vh] flex-col">
            {/* Header Modal */}
            <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h3 className="text-xl font-black text-slate-900">
                    {selectedClass.name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                    <span className="font-mono">{selectedClass.code}</span>
                    <span>·</span>
                    <span>
                      <strong className="text-slate-800">
                        {selectedClass.examPreviews.length} bài ôn tập
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      <strong className="text-slate-800">
                        {selectedClass.materials.length} tài liệu
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      {selectedClass.studentCount}/{selectedClass.maxCapacity} SV
                    </span>
                    {!selectedClass.isOpen && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                        Đã đóng
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Đóng cửa sổ xem lớp"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Body Modal */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-5 fbu-palette-scroll">
              {modalView === "inspect" && (
                <>
                  {isStaffViewer ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/75 px-3.5 py-2.5 text-xs font-semibold text-blue-950">
                      {isSelectedClassManaged
                        ? "Bạn đang phụ trách lớp này. Bấm "
                        : `Bạn đang xem với vai trò ${
                            isAdminViewer ? "Quản trị viên" : "Giảng viên"
                          }. Bấm `}
                      <strong>
                        {isSelectedClassManaged ? "Vào lớp" : "Quản lý"}
                      </strong>
                      {isSelectedClassManaged
                        ? " để quản lý học sinh, tài liệu và duyệt đơn."
                        : " để mở trang chi tiết lớp."}
                    </div>
                  ) : isSelectedClassEnrolled ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
                      Bạn đã tham gia lớp này. Bấm <strong>Vào lớp</strong> ở cuối cửa sổ để học và làm bài ngay.
                    </div>
                  ) : isSelectedClassPending ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                      Yêu cầu vào lớp của bạn đang chờ Admin hoặc giáo viên duyệt.
                    </div>
                  ) : isSelectedClassFree ? (
                    <div className="grid gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-lg bg-white/90 px-3 py-2 border border-emerald-200">
                        <strong className="text-emerald-700">Miễn phí</strong>
                      </div>
                      <div className="rounded-lg bg-white/90 px-3 py-2 border border-blue-100">
                        <strong className="text-slate-900">Điền tên, SĐT, Gmail</strong>
                      </div>
                      <div className="rounded-lg bg-white/90 px-3 py-2 border border-blue-100">
                        <strong className="text-blue-800">
                          {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày · Premium {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS}
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-lg bg-white/90 px-3 py-2 border border-blue-100">
                        <strong className="text-amber-800">
                          {formatMaterialPriceVnd(selectedClassPrice)}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-white/90 px-3 py-2 border border-blue-100">
                        <strong className="text-slate-900">
                          QR VietQR hoặc Zalo {zalo.digits}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-white/90 px-3 py-2 border border-blue-100">
                        <strong className="text-blue-800">Mở lớp tự động</strong>
                      </div>
                    </div>
                  )}

                  {/* Tài liệu học tập của lớp */}
                  <section className="space-y-3">
                    <h4 className="inline-flex items-center gap-2 text-base font-extrabold text-slate-900">
                      <FileText className="h-4 w-4 text-blue-700" />
                      <span>
                        Tài liệu ({selectedClass.materials.length})
                      </span>
                    </h4>

                    {selectedClass.materials.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                        Chưa có tài liệu cho lớp này.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedClass.materials.map((mat) => {
                          const meta = MATERIAL_KIND_META[mat.kind];
                          return (
                            <div
                              key={mat.id}
                              data-testid={`class-material-item-${mat.id}`}
                              className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                            >
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
                                {renderMaterialIcon(mat.kind, "h-4 w-4")}
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="min-w-0 break-words [overflow-wrap:anywhere] text-sm sm:text-base font-bold text-slate-900">
                                  {mat.title}
                                </div>
                                {mat.description && (
                                  <p className="text-xs leading-relaxed text-slate-500">
                                    {mat.description}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeCls}`}
                                  >
                                    {meta.shortLabel}
                                  </span>
                                  {mat.formatLabel && (
                                    <span className="text-[11px] text-slate-400">
                                      {mat.formatLabel}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Học liệu & Bộ đề đang có trong lớp */}
                  <section className="space-y-3 border-t border-slate-200 pt-4">
                    <h4 className="inline-flex items-center gap-2 text-base font-extrabold text-slate-900">
                      <BookOpenCheck className="h-4 w-4 text-indigo-700" />
                      <span>
                        Bài ôn tập ({selectedClass.examPreviews.length})
                      </span>
                    </h4>

                    {selectedClass.examPreviews.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                        Chưa có bài ôn tập trong lớp này.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {sortExamPreviewsAscending(selectedClass.examPreviews).map((ex) => {
                          const revealMeta = getRevealModeMeta(ex.revealMode);
                          const isGuestViewer = !prefillBuyer;
                          const isStudentViewer = Boolean(prefillBuyer?.studentCode);
                          return (
                            <div
                              key={ex.id}
                              data-testid={`class-exam-preview-${ex.id}`}
                              role={isGuestViewer ? "button" : undefined}
                              tabIndex={isGuestViewer ? 0 : undefined}
                              onClick={
                                isGuestViewer
                                  ? () => {
                                      setLoginPromptExam(ex);
                                      setModalView("login_required");
                                    }
                                  : undefined
                              }
                              onKeyDown={
                                isGuestViewer
                                  ? (e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setLoginPromptExam(ex);
                                        setModalView("login_required");
                                      }
                                    }
                                  : undefined
                              }
                              className={`flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:flex-row sm:items-start transition ${
                                isGuestViewer
                                  ? "cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  : ""
                              }`}
                            >
                              <div className="relative aspect-[2/1] w-full shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:w-36">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={ex.coverImageUrl}
                                  alt={`Ảnh bìa: ${ex.title}`}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover"
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0 break-words [overflow-wrap:anywhere] text-sm sm:text-base font-bold text-slate-900">
                                    {ex.title}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                        revealMeta.key === "PRACTICE_IMMEDIATE"
                                          ? "fbu-modal-mode-practice"
                                          : revealMeta.key === "EXAM_AFTER_CLOSE"
                                          ? "fbu-modal-mode-strict"
                                          : "fbu-modal-mode-exam"
                                      }`}
                                    >
                                      {revealMeta.shortLabel}
                                    </span>
                                    {ex.isMiniTest && (
                                      <span className="fbu-modal-minitest-tag inline-flex items-center gap-0.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold">
                                        <Zap className="h-2.5 w-2.5" />
                                        Mini Test
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {ex.description && (
                                  <p className="text-xs leading-relaxed text-slate-500">
                                    {ex.description}
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                  <span>
                                    <strong>{ex.questionCount}</strong> câu
                                  </span>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3 text-slate-400" />
                                    {ex.durationMinutes} phút
                                  </span>
                                  {ex.sections.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="flex flex-wrap items-center gap-1">
                                        {ex.sections.map((sec, idx) => (
                                          <span
                                            key={`${ex.id}-${sec.type}-${idx}`}
                                            className="fbu-modal-section-tag rounded-md border px-2 py-0.5 text-[11px] font-bold"
                                          >
                                            {getSectionTypeViLabel(sec.type)}
                                          </span>
                                        ))}
                                      </span>
                                    </>
                                  )}
                                </div>

                                <div className="pt-1 flex flex-wrap items-center gap-2">
                                  {isGuestViewer ? (
                                    <button
                                      type="button"
                                      data-testid={`class-exam-login-prompt-btn-${ex.id}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setLoginPromptExam(ex);
                                        setModalView("login_required");
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-bold text-blue-700 transition hover:bg-blue-50"
                                    >
                                      <Lock className="h-3 w-3 shrink-0" />
                                      <span>Đăng nhập để làm bài ôn tập</span>
                                    </button>
                                  ) : isStudentViewer ? (
                                    <Link
                                      href={`/student/exams/${ex.id}`}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 transition hover:bg-blue-100"
                                    >
                                      <BookOpenCheck className="h-3 w-3 shrink-0" />
                                      <span>Mở bài ôn tập →</span>
                                    </Link>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}

              {modalView === "login_required" && loginPromptExam && (
                <div
                  data-testid="guest-exam-login-required-panel"
                  className="space-y-4 py-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setLoginPromptExam(null);
                      setModalView("inspect");
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{`Quay lại danh sách bài ôn tập lớp ${selectedClass.code}`}</span>
                  </button>

                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 text-center space-y-3">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                      <Lock className="h-6 w-6" />
                    </div>
                    <h4 className="text-base font-extrabold text-slate-900">
                      Vui lòng đăng nhập để làm bài ôn tập
                    </h4>
                    <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-700">
                      Bạn đang xem trước bài{" "}
                      <strong className="text-slate-900">
                        {loginPromptExam.title}
                      </strong>{" "}
                      ({loginPromptExam.questionCount} câu ·{" "}
                      {loginPromptExam.durationMinutes} phút). Để làm bài, lưu
                      tiến độ và xem đáp án chi tiết, vui lòng đăng nhập tài
                      khoản Learn on FBU (hoặc đăng ký tài khoản miễn phí).
                    </p>
                    <div className="flex flex-col justify-center gap-2.5 pt-2 sm:flex-row">
                      <Link
                        href={`/login?next=${encodeURIComponent(
                          `/student/exams/${loginPromptExam.id}`
                        )}`}
                        data-testid="guest-exam-login-cta"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-800"
                      >
                        <LogIn className="h-4 w-4 shrink-0" />
                        <span>Đăng nhập để làm bài</span>
                      </Link>
                      <Link
                        href="/register"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                      >
                        <UserPlus className="h-4 w-4 shrink-0" />
                        <span>Đăng ký tài khoản</span>
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {modalView === "purchase" && (
                <form
                  id="class-material-purchase-form"
                  onSubmit={handleSubmitOrder}
                  noValidate
                  className="space-y-4"
                >
                  <button
                    type="button"
                    onClick={() => setModalView("inspect")}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Quay lại xem tài liệu trong lớp {selectedClass.code}</span>
                  </button>

                  {!isSelectedClassFree &&
                    visibleSavedOrder &&
                    (visibleSavedOrder.classCode === selectedClass.code ||
                      visibleSavedOrder.extraClassCode === selectedClass.code) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                        <span>
                          Bạn đang có đơn{" "}
                          <strong className="font-mono text-blue-700">
                            {visibleSavedOrder.orderCode}
                          </strong>{" "}
                          đã lưu sẵn thông tin.
                        </span>
                        <button
                          type="button"
                          onClick={() => resumeSavedOrder(visibleSavedOrder)}
                          className="rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-400"
                        >
                          Mở lại trang thanh toán QR →
                        </button>
                      </div>
                    )}

                  {isSelectedClassEnrolled ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
                      Bạn đã tham gia lớp này. Bấm <strong>Vào lớp</strong> ở cuối cửa sổ để học và làm bài ngay.
                    </div>
                  ) : isSelectedClassPending ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                      Yêu cầu vào lớp của bạn đang chờ Admin hoặc giáo viên duyệt.
                    </div>
                  ) : isSelectedClassFree ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-extrabold text-slate-900">
                          Gửi yêu cầu vào lớp miễn phí {selectedClass.code}
                        </div>
                        <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
                          Miễn phí · Chờ duyệt
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        Lớp gồm{" "}
                        <strong>
                          {selectedClass.materials.length} tài liệu học tập
                        </strong>{" "}
                        và{" "}
                        <strong>
                          {selectedClass.examPreviews.length} bộ đề &amp; bài ôn tập
                        </strong>{" "}
                        thuộc lớp <strong>{selectedClass.name}</strong> (Thường{" "}
                        {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài ·
                        Premium {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài).
                        Không cần chuyển khoản, nhưng yêu cầu của bạn cần{" "}
                        <strong>Admin hoặc giáo viên lớp duyệt</strong> trước khi vào lớp làm bài.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-extrabold text-slate-900">
                          Đăng ký lớp {selectedClass.code}
                        </div>
                        <span className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-extrabold text-white">
                          {formatMaterialPriceVnd(selectedClassPrice)}
                        </span>
                      </div>

                      <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-950">
                        <div className="text-[11px] text-blue-900">
                          Thường: <strong>{STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài</strong> · Premium:{" "}
                          <strong>{PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS} lượt/ngày/bài</strong> (reset 00:00 giờ VN)
                        </div>
                      </div>
                      <p className="text-xs text-slate-700">
                        Bao gồm{" "}
                        <strong>{selectedClass.materials.length} tài liệu học tập</strong>{" "}
                        và{" "}
                        <strong>
                          {selectedClass.examPreviews.length} bộ đề &amp; bài ôn tập
                        </strong>{" "}
                        thuộc lớp <strong>{selectedClass.name}</strong>.
                      </p>
                      {(selectedClass.materialPaymentNote || supportContact?.bankInfo) && (
                        <div className="border-t border-amber-200/80 pt-2 text-xs leading-relaxed text-amber-950 whitespace-pre-line">
                          {selectedClass.materialPaymentNote || supportContact?.bankInfo}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 border-t border-amber-200/70 pt-2">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Hoặc nhắn trực tiếp để nhận STK / QR:
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyAndChat("messenger")}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0084FF] px-2.5 py-1 text-[11px] font-bold text-white hover:brightness-110"
                        >
                          <MessageCircle className="h-3 w-3" />
                          <span>Messenger</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyAndChat("zalo")}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0068FF] px-2.5 py-1 text-[11px] font-bold text-white hover:brightness-110"
                        >
                          <MessageCircle className="h-3 w-3" />
                          <span>Zalo ({zalo.digits})</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {duplicateNotice && (
                    <div
                      role="alert"
                      data-testid="duplicate-order-notice"
                      className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <span className="font-semibold leading-relaxed">
                          {duplicateNotice.message}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        {duplicateNotice.duplicateType === "PENDING_ORDER" &&
                        duplicateNotice.existingOrderCode ? (
                          <button
                            type="button"
                            onClick={() => {
                              const code = duplicateNotice.existingOrderCode!;
                              const contact =
                                duplicateNotice.contactForRecover || "";
                              closeModal();
                              setRecoverOrderCode(code);
                              setRecoverContact(contact);
                              setRecoverErr("");
                              setShowRecoverBox(true);
                              if (typeof window !== "undefined") {
                                document
                                  .getElementById("classes-showcase")
                                  ?.scrollIntoView({ behavior: "smooth" });
                              }
                            }}
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800"
                          >
                            Mở lại đơn {duplicateNotice.existingOrderCode} để thanh toán →
                          </button>
                        ) : duplicateNotice.isLoggedIn ? (
                          <Link
                            href="/student"
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            Vào trang Sinh viên học ngay →
                          </Link>
                        ) : (
                          <Link
                            href="/login"
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800"
                          >
                            Đăng nhập để vào học ngay →
                          </Link>
                        )}
                      </div>
                    </div>
                  )}

                  {formError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    {prefillBuyer ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
                        Đang đăng ký bằng tài khoản:{" "}
                        <strong>
                          {prefillBuyer.fullName}
                          {prefillBuyer.studentCode ? ` (${prefillBuyer.studentCode})` : ""}
                        </strong>
                        . Vui lòng kiểm tra / điền đủ Họ tên, Số điện thoại và Gmail bên dưới rồi bấm{" "}
                        <strong>
                          {isSelectedClassFree ? "Gửi yêu cầu vào lớp" : "Tiếp tục"}
                        </strong>
                        .
                      </div>
                    ) : isSelectedClassFree ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs leading-relaxed text-amber-950">
                        <strong>Gửi yêu cầu vào lớp miễn phí (chờ duyệt):</strong> Điền đủ{" "}
                        <strong>Họ tên, Số điện thoại, Gmail</strong> rồi bấm{" "}
                        <strong>Gửi yêu cầu vào lớp</strong>. Không cần chuyển khoản hay quét QR. Tài khoản và lớp sẽ ở trạng thái{" "}
                        <strong>Chờ Admin/giáo viên duyệt</strong> — khi được duyệt bạn mới vào lớp làm bài và nhận thư xác nhận qua Gmail. Nếu chưa thấy thư, hãy kiểm tra mục <strong>Spam/Thư rác</strong>.
                      </div>
                    ) : (
                      <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs leading-relaxed text-blue-950">
                        <strong>Bước 1 — Nhập thông tin liên hệ:</strong> Điền đủ{" "}
                        <strong>Họ tên, Số điện thoại, Gmail</strong> rồi bấm{" "}
                        <strong>Tiếp tục</strong> để lưu đơn và nhận mã QR VietQR. Sau khi chuyển khoản đúng nội dung, hệ thống tự duyệt và mở lớp. Sau khi đăng ký, thông tin tài khoản sẽ được gửi qua Gmail. Nếu chưa thấy thư trong Hộp thư đến, hãy kiểm tra mục <strong>Spam/Thư rác</strong> và bấm ‘Không phải thư rác’ để lần sau thư vào đúng hộp thư đến.
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="guest-buyer-name"
                          className="mb-1 block text-[11px] font-semibold text-slate-700"
                        >
                          Họ và tên *
                        </label>
                        <input
                          id="guest-buyer-name"
                          data-testid="guest-buyer-name"
                          type="text"
                          required
                          maxLength={100}
                          value={guestBuyerName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGuestBuyerName(val);
                            if (fieldErrors.buyerName) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                buyerName: validateBuyerNameField(val) ?? undefined,
                              }));
                            }
                          }}
                          placeholder="VD: Nguyễn Văn A"
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-xs outline-none ${
                            fieldErrors.buyerName
                              ? "border-red-500 focus:border-red-600"
                              : "border-slate-300 focus:border-blue-600"
                          }`}
                        />
                        {fieldErrors.buyerName && (
                          <p
                            role="alert"
                            data-testid="buyer-name-error"
                            className="mt-1 text-[11px] font-medium text-red-600"
                          >
                            {fieldErrors.buyerName}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="guest-buyer-phone"
                          className="mb-1 block text-[11px] font-semibold text-slate-700"
                        >
                          Số điện thoại (10 số) *
                        </label>
                        <input
                          id="guest-buyer-phone"
                          data-testid="guest-buyer-phone"
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={20}
                          value={guestBuyerPhone}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGuestBuyerPhone(val);
                            if (fieldErrors.buyerPhone) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                buyerPhone: validateBuyerPhoneField(val) ?? undefined,
                              }));
                            }
                          }}
                          placeholder="VD: 0912345678"
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-xs outline-none ${
                            fieldErrors.buyerPhone
                              ? "border-red-500 focus:border-red-600"
                              : "border-slate-300 focus:border-blue-600"
                          }`}
                        />
                        {fieldErrors.buyerPhone && (
                          <p
                            role="alert"
                            data-testid="buyer-phone-error"
                            className="mt-1 text-[11px] font-medium text-red-600"
                          >
                            {fieldErrors.buyerPhone}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="guest-buyer-email"
                          className="mb-1 block text-[11px] font-semibold text-slate-700"
                        >
                          Gmail *
                        </label>
                        <input
                          id="guest-buyer-email"
                          data-testid="guest-buyer-email"
                          type="email"
                          required
                          maxLength={120}
                          value={guestBuyerEmail}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGuestBuyerEmail(val);
                            if (fieldErrors.buyerEmail) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                buyerEmail: validateBuyerEmailField(val) ?? undefined,
                              }));
                            }
                          }}
                          placeholder="VD: nguyenvana@gmail.com"
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-xs outline-none ${
                            fieldErrors.buyerEmail
                              ? "border-red-500 focus:border-red-600"
                              : "border-slate-300 focus:border-blue-600"
                          }`}
                        />
                        {fieldErrors.buyerEmail && (
                          <p
                            role="alert"
                            data-testid="buyer-email-error"
                            className="mt-1 text-[11px] font-medium text-red-600"
                          >
                            {fieldErrors.buyerEmail}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <LazyTurnstileWidget
                    onTokenChange={setTurnstileToken}
                    resetSignal={turnstileReset}
                  />
                </form>
              )}

              {modalView === "success" && createdOrder && (
                <div data-testid="material-order-success" className="space-y-4">
                  <LazyOrderCheckoutPanel
                    key={createdOrder.orderCode}
                    order={createdOrder}
                    messengerUrl={supportContact?.messengerUrl}
                    zaloPhone={supportContact?.zaloPhone}
                    onFulfilled={() => {
                      if (createdOrder.hasLinkedStudent) {
                        clearSavedGuestOrder();
                      }
                    }}
                    onOrderClaimed={() => {
                      clearSavedGuestOrder();
                    }}
                  />
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-6">
              {modalView === "inspect" && (
                <>
                  <div className="text-xs text-slate-600">
                    {isStaffViewer ? (
                      <span className="font-semibold text-blue-700">
                        {isSelectedClassManaged
                          ? "Lớp bạn đang phụ trách trực tiếp."
                          : `Chế độ ${
                              isAdminViewer ? "Quản trị viên" : "Giảng viên"
                            } — không cần đăng ký mua lớp.`}
                      </span>
                    ) : isSelectedClassEnrolled ? (
                      <span className="font-semibold text-emerald-700">
                        Bạn đã vào lớp này và có thể làm bài ngay.
                      </span>
                    ) : isSelectedClassPending ? (
                      <span className="font-semibold text-amber-800">
                        Yêu cầu đang chờ Admin/giáo viên duyệt.
                      </span>
                    ) : selectedClass.materialPurchaseEnabled &&
                      (selectedClass.materials.length > 0 ||
                        selectedClass.examPreviews.length > 0) ? (
                      <span>
                        {selectedClass.materials.length > 0 ? "Gói tài liệu" : "Học phần"}
                        {selectedClass.materials.length === 0 ? " (chưa có tài liệu riêng)" : ""}
                        :{" "}
                        <strong
                          className={
                            isSelectedClassFree ? "text-emerald-700" : "text-amber-700"
                          }
                        >
                          {formatMaterialPriceVnd(selectedClassPrice)}
                        </strong>
                      </span>
                    ) : selectedClass.materialPurchaseEnabled ? (
                      <span>
                        Chưa có bài ôn tập/tài liệu công khai — tạm chưa mở đăng ký.
                      </span>
                    ) : (
                      <span>Nội dung chỉ dành cho sinh viên đã tham gia lớp.</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Đóng
                    </button>
                    {isStaffViewer ? (
                      <Link
                        href={selectedClassStaffHref}
                        data-testid={
                          isSelectedClassManaged
                            ? "enter-managed-class-btn"
                            : "manage-class-btn"
                        }
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-blue-800 active:scale-[0.97]"
                      >
                        <GraduationCap className="h-4 w-4" />
                        <span>
                          {isSelectedClassManaged ? "Vào lớp" : "Quản lý"}
                        </span>
                      </Link>
                    ) : isSelectedClassEnrolled ? (
                      <Link
                        href={`/student/classes?classId=${encodeURIComponent(selectedClass.id)}`}
                        data-testid="enter-enrolled-class-btn"
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.97]"
                      >
                        <GraduationCap className="h-4 w-4" />
                        <span>Vào lớp</span>
                      </Link>
                    ) : isSelectedClassPending ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-4 py-2 text-xs font-bold text-amber-900">
                        Chờ duyệt
                      </span>
                    ) : selectedClass.materialPurchaseEnabled &&
                      (selectedClass.materials.length > 0 ||
                        selectedClass.examPreviews.length > 0) ? (
                      <button
                        type="button"
                        data-testid="buy-class-materials-btn"
                        onClick={openPurchaseForm}
                        className={`ux-sheen-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold shadow-sm transition active:scale-[0.97] ${
                          isSelectedClassFree
                            ? "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "bg-amber-500 text-slate-950 hover:bg-amber-400"
                        }`}
                      >
                        <ShoppingBag className="h-4 w-4" />
                        <span>
                          {isSelectedClassExpired
                            ? "Gia hạn đợt mới"
                            : isSelectedClassFree
                            ? "Đăng ký vào lớp"
                            : selectedClass.materials.length > 0
                            ? "Đăng ký vào lớp & Mua tài liệu"
                            : "Đăng ký vào lớp & Mở đề"}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </>
              )}

              {modalView === "login_required" && (
                <>
                  <span className="text-[11px] font-medium text-slate-600">
                    Cần tài khoản đã đăng nhập và được duyệt vào lớp để làm bài.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginPromptExam(null);
                      setModalView("inspect");
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Quay lại
                  </button>
                </>
              )}

              {modalView === "purchase" && (
                <>
                  <span className="text-[11px] text-slate-500">
                    {isSelectedClassFree
                      ? "Bấm Gửi yêu cầu vào lớp để đăng ký. Admin hoặc giáo viên duyệt xong bạn mới vào học được."
                      : "Bấm Tiếp tục để lưu thông tin đơn và hiện mã QR VietQR thanh toán (chuyển khoản đúng hệ thống tự duyệt và mở lớp)."}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setModalView("inspect")}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Quay lại
                    </button>
                    <button
                      type="submit"
                      form="class-material-purchase-form"
                      disabled={submitting}
                      data-testid="submit-material-order-btn"
                      className={`inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-60 ${
                        isSelectedClassFree
                          ? "bg-emerald-600 hover:bg-emerald-700"
                          : "bg-blue-700 hover:bg-blue-800"
                      }`}
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShoppingBag className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {submitting
                          ? isSelectedClassFree
                            ? "Đang gửi yêu cầu..."
                            : "Đang tạo đơn & mã QR..."
                          : isSelectedClassFree
                          ? "Gửi yêu cầu vào lớp"
                          : "Tiếp tục →"}
                      </span>
                    </button>
                  </div>
                </>
              )}

              {modalView === "success" && (
                <>
                  <span className="text-[11px] font-semibold text-amber-800">
                    {createdOrder?.requiresApproval ||
                    createdOrder?.approvalStatus === "PENDING"
                      ? "Yêu cầu đang chờ Admin hoặc giáo viên lớp duyệt trước khi mở lớp."
                      : createdOrder?.approvalStatus === "REJECTED"
                      ? "Yêu cầu chưa được duyệt — liên hệ CSKH/Zalo 0356458178."
                      : createdOrder?.isFreeEnrollment || createdOrder?.amountVnd === 0
                      ? "Đã được duyệt, bạn có thể vào lớp học."
                      : "Lưu lại mã yêu cầu để đối chiếu khi nhận tài liệu."}
                  </span>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-xl bg-blue-700 px-5 py-2 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    Đóng
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </AnimatedModal>
      </div>
    </section>
  );
}
