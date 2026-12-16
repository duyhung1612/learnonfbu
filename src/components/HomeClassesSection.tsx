"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import type { MaterialKind } from "@prisma/client";
import {
  AlertCircle,
  ArrowLeft,
  BookOpenCheck,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Film,
  FolderOpen,
  GraduationCap,
  Headphones,
  Loader2,
  Lock,
  MessageCircle,
  Presentation,
  Search,
  ShoppingBag,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  formatBuyerContact,
  formatMaterialPriceVnd,
  getSectionTypeViLabel,
  getSourceFormatLabel,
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
import type { HomeActiveBatchSummary } from "@/lib/home-public-data";
import { AnimatedModal, UX_EASE } from "./MotionPrimitives";
import { BatchDeadlineCountdown } from "./BatchDeadlineCountdown";
import {
  CheckoutOrderPayload,
  OrderCheckoutPanel,
} from "./OrderCheckoutPanel";
import {
  IS_TURNSTILE_CLIENT_ENABLED,
  TurnstileWidget,
} from "./TurnstileWidget";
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
  prefillBuyer = null,
  supportContact,
  sectionTitle = "Các lớp học & Tài liệu bên trong từng lớp",
  sectionSubtitle = "Nhấn vào một lớp bất kỳ để xem tài liệu bên trong, mức giá vào lớp và đăng ký chuyển khoản tự động hoặc nhắn CSKH (Messenger · Zalo).",
}: {
  classes: PublicClassShowcaseItem[];
  activeBatch?: HomeActiveBatchSummary;
  prefillBuyer?: PrefillBuyerInfo | null;
  supportContact?: HomeClassesSupportContact;
  sectionTitle?: string;
  sectionSubtitle?: string;
}) {
  const { showToast } = useToast();
  const [selectedClass, setSelectedClass] =
    useState<PublicClassShowcaseItem | null>(null);
  const [modalView, setModalView] = useState<"inspect" | "purchase" | "success">(
    "inspect"
  );

  const [orderType, setOrderType] = useState<"SINGLE_MODULE" | "BUNDLE_2_MODULES">(
    "SINGLE_MODULE"
  );
  const [extraClassId, setExtraClassId] = useState("");
  const [guestBuyerName, setGuestBuyerName] = useState("");
  const [guestBuyerPhone, setGuestBuyerPhone] = useState("");
  const [guestBuyerEmail, setGuestBuyerEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    buyerName?: string;
    buyerPhone?: string;
    buyerEmail?: string;
    extraClassId?: string;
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
  const bundleDefaultPrice = activeBatch?.bundle2ModulesPrice ?? 40000;
  const extraAttemptsPrice = activeBatch?.extraAttemptsPrice ?? 15000;
  const selectedClassPrice = selectedClass
    ? resolveClassMaterialPrice(selectedClass.materialPrice, singleDefaultPrice)
    : singleDefaultPrice;
  const isSelectedClassFree =
    Boolean(selectedClass) && isFreeMaterialPrice(selectedClassPrice);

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
    setOrderType("SINGLE_MODULE");
    setExtraClassId("");
    applyPrefillBuyerFields();
  }

  function openDirectBuy(cls: PublicClassShowcaseItem) {
    clearOpenCheckoutSessionOrder();
    setSelectedClass(cls);
    setFormError("");
    setDuplicateNotice(null);
    setCreatedOrder(null);
    setOrderType("SINGLE_MODULE");
    setExtraClassId("");
    applyPrefillBuyerFields();
    setModalView("purchase");
  }

  function closeModal() {
    if (submitting) return;
    clearOpenCheckoutSessionOrder();
    setSelectedClass(null);
    setModalView("inspect");
    setFormError("");
    setDuplicateNotice(null);
    setFieldErrors({});
  }

  function openPurchaseForm() {
    setFormError("");
    setDuplicateNotice(null);
    setOrderType("SINGLE_MODULE");
    setExtraClassId("");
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
      extraClassId?: string;
    } = {};

    if (orderType === "BUNDLE_2_MODULES" && !extraClassId) {
      nextFieldErrors.extraClassId = "Vui lòng chọn thêm học phần thứ 2 cho gói combo.";
    }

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
          orderType: isSelectedClassFree ? "SINGLE_MODULE" : orderType,
          extraClassId: isSelectedClassFree
            ? null
            : orderType === "BUNDLE_2_MODULES"
            ? extraClassId
            : null,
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
                ? "Không thể đăng ký vào lớp miễn phí. Vui lòng thử lại."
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
        accountCreated: Boolean(data.order?.accountCreated),
        credentialsEmailed: Boolean(data.order?.credentialsEmailed),
        autoSignedIn: Boolean(data.order?.autoSignedIn),
        accountIssuanceBlockedReason:
          data.order?.accountIssuanceBlockedReason ?? null,
      };
      setCreatedOrder(nextCreatedOrder);
      if (
        nextCreatedOrder.isFreeEnrollment ||
        (nextCreatedOrder.status === "CONFIRMED" &&
          nextCreatedOrder.hasLinkedStudent)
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
  const saleModules = readyClasses.filter((c) => c.materialPurchaseEnabled);

  return (
    <section
      id="classes-showcase"
      data-testid="home-classes-section"
      className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-8"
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

      {/* MỤC HỌC PHẦN ĐANG MỞ BÁN TRỰC TIẾP NGAY DƯỚI TRANG CHỦ */}
      {saleModules.length > 0 && (
        <div
          data-testid="home-modules-catalog"
          className="rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-white to-amber-50/60 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
                <ShoppingBag className="h-3.5 w-3.5 text-amber-700" />
                {activeBatch ? activeBatch.name : "Gói ôn tập theo đợt"}
              </span>
              <h2 className="mt-1.5 text-xl font-extrabold text-slate-900 sm:text-2xl">
                Học phần đang mở bán đợt này
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Gói 1 học phần:{" "}
                <strong className="text-blue-700">
                  {formatMaterialPriceVnd(singleDefaultPrice)}
                </strong>{" "}
                (3 lượt/bài) · Combo 2 học phần:{" "}
                <strong className="text-emerald-700">
                  {formatMaterialPriceVnd(bundleDefaultPrice)}
                </strong>{" "}
                · Mua thêm 3 lượt:{" "}
                <strong className="text-amber-700">
                  {formatMaterialPriceVnd(extraAttemptsPrice)}
                </strong>
                {activeBatch?.endsAt && (
                  <span className="mt-1 block">
                    <BatchDeadlineCountdown
                      endsAt={activeBatch.endsAt}
                      prefix="Hết hạn đợt: "
                    />
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowRecoverBox((v) => !v);
                setRecoverErr("");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 shadow-2xs hover:bg-blue-50"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Đã thanh toán? Tra cứu mã đơn FBU</span>
            </button>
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
                  placeholder="Mã đơn (VD: FBU3A9F12)"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  required
                  value={recoverContact}
                  onChange={(e) => setRecoverContact(e.target.value)}
                  placeholder="Email hoặc SĐT/Zalo đã điền"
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

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {saleModules.map((mod) => {
              const price = resolveClassMaterialPrice(
                mod.materialPrice,
                singleDefaultPrice
              );
              const isFree = isFreeMaterialPrice(price);
              return (
                <div
                  key={`module-card-${mod.id}`}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-blue-400 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                        {mod.moduleTag || mod.code}
                      </span>
                      <span
                        className={`text-sm font-black ${
                          isFree ? "text-emerald-700" : "text-amber-700"
                        }`}
                      >
                        {formatMaterialPriceVnd(price)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 line-clamp-2">
                      {mod.name}
                    </h3>
                    <div className="text-[11px] text-slate-500">
                      Mã lớp: <span className="font-mono">{mod.code}</span> ·{" "}
                      <strong>{mod.examPreviews.length}</strong> bài ôn tập
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openDirectBuy(mod)}
                      data-testid={`module-buy-btn-${mod.code}`}
                      className={`flex-1 rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${
                        isFree
                          ? "bg-emerald-600 hover:bg-emerald-700"
                          : "bg-blue-700 hover:bg-blue-800"
                      }`}
                    >
                      {isFree ? "Vào lớp miễn phí" : "Mua"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openClassInspect(mod)}
                      className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Xem đề
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-blue-800">
            <GraduationCap className="h-3.5 w-3.5" />
            Danh sách lớp học phần
          </span>
          <h2 className="mt-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
            {sectionTitle}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm">
            {sectionSubtitle}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 shadow-2xs">
          <Eye className="h-3.5 w-3.5 text-blue-600" />
          <span>{readyClasses.length} lớp công khai · Chế độ chỉ xem</span>
        </span>
      </div>

      {readyClasses.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Hiện chưa có lớp học phần nào mở bán tài liệu và bài ôn tập.
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {readyClasses.map((cls, idx) => {
            const totalItems = cls.materials.length + cls.examPreviews.length;
            const previewTitles = [
              ...cls.materials.map((m) => ({
                id: `m-${m.id}`,
                title: m.title,
                tag: MATERIAL_KIND_META[m.kind].shortLabel,
              })),
              ...cls.examPreviews.map((ex) => ({
                id: `e-${ex.id}`,
                title: ex.title,
                tag: getRevealModeMeta(ex.revealMode).shortLabel,
              })),
            ];
            const visiblePreviews = previewTitles.slice(0, 2);
            const resolvedCardPrice = resolveClassMaterialPrice(
              cls.materialPrice,
              singleDefaultPrice
            );
            const isFreeCard = isFreeMaterialPrice(resolvedCardPrice);

            return (
              <motion.button
                key={cls.id}
                type="button"
                data-testid={`home-class-card-${cls.code}`}
                onClick={() => openClassInspect(cls)}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                viewport={{ once: true, amount: 0.08 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.04, 0.16),
                  ease: UX_EASE,
                }}
                className="group relative flex w-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-blue-400 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <div
                  className={`h-1.5 w-full ${
                    cls.isOpen
                      ? "bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500"
                      : "bg-slate-300"
                  }`}
                />

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-lg bg-blue-700 px-2.5 py-1 font-mono text-xs font-extrabold tracking-wide text-white shadow-2xs">
                        {cls.code}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          cls.isOpen
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {cls.isOpen ? "Đang mở lớp" : "Đã đóng"}
                      </span>
                    </div>

                    <h3 className="mt-3 line-clamp-2 text-base font-extrabold leading-snug text-slate-900 transition-colors group-hover:text-blue-700">
                      {cls.name}
                    </h3>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          {cls.studentCount}/{cls.maxCapacity}
                        </span>
                      </span>
                    </div>

                    {/* Tóm tắt những gì đang có bên trong lớp */}
                    <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3.5 w-3.5 text-blue-600" />
                          {cls.materials.length} tài liệu
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <BookOpenCheck className="h-3.5 w-3.5 text-indigo-600" />
                          {cls.examPreviews.length} bộ đề &amp; bài ôn
                        </span>
                      </div>

                      {visiblePreviews.length > 0 ? (
                        <ul className="space-y-1 border-t border-slate-200/70 pt-2">
                          {visiblePreviews.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center gap-1.5 text-[11px] text-slate-600"
                            >
                              <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 border border-slate-200">
                                {item.tag}
                              </span>
                              <span className="truncate">{item.title}</span>
                            </li>
                          ))}
                          {totalItems > visiblePreviews.length && (
                            <li className="text-[11px] font-medium text-blue-700">
                              +{totalItems - visiblePreviews.length} mục tài liệu khác bên trong...
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="border-t border-slate-200/70 pt-2 text-[11px] text-slate-500">
                          Giảng viên đang cập nhật tài liệu cho lớp này.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    {cls.materialPurchaseEnabled && totalItems > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                          isFreeCard
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        <ShoppingBag className="h-3 w-3 shrink-0" />
                        <span>
                          {isFreeCard
                            ? "Miễn phí · Vào lớp miễn phí"
                            : `${formatMaterialPriceVnd(resolvedCardPrice)} · Mua vào lớp`}
                        </span>
                      </span>
                    ) : cls.materialPurchaseEnabled ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 border border-slate-200">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>Đang cập nhật · Tạm chưa bán</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <Lock className="h-3 w-3" />
                        <span>Chỉ xem danh mục</span>
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 font-bold text-blue-700">
                      <span>Xem bên trong</span>
                      <ChevronRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}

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
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-blue-700 px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                      {selectedClass.code}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        selectedClass.isOpen
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-100 text-slate-600"
                      }`}
                    >
                      {selectedClass.isOpen ? "Đang mở lớp" : "Đã đóng"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                      <Eye className="h-3 w-3" />
                      <span>
                        {modalView === "inspect"
                          ? "Chế độ chỉ xem"
                          : modalView === "purchase" && isSelectedClassFree
                          ? "Vào lớp miễn phí"
                          : modalView === "success" &&
                            (createdOrder?.isFreeEnrollment ||
                              isSelectedClassFree)
                          ? "Vào lớp miễn phí"
                          : "Mua tài liệu của lớp"}
                      </span>
                    </span>
                  </div>

                  <h3 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                    {selectedClass.name}
                  </h3>
                  <p className="text-xs text-slate-600">
                    Sĩ số: {selectedClass.studentCount}/
                    {selectedClass.maxCapacity} ·{" "}
                    <strong>{selectedClass.materials.length} tài liệu</strong> ·{" "}
                    <strong>
                      {selectedClass.examPreviews.length} bộ đề &amp; bài ôn
                    </strong>
                  </p>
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
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs leading-relaxed text-blue-950 space-y-1.5">
                    <div className="flex items-center gap-2 font-bold text-blue-900">
                      <Eye className="h-4 w-4 shrink-0 text-blue-700" />
                      <span>
                        {isSelectedClassFree
                          ? `Cách vào lớp miễn phí ${selectedClass.code}:`
                          : `Quy trình 3 bước để mở khóa & vào lớp ${selectedClass.code}:`}
                      </span>
                    </div>
                    {isSelectedClassFree ? (
                      <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
                        <div className="rounded-lg bg-white/85 px-2.5 py-1.5 border border-emerald-200">
                          <strong className="text-emerald-700">1. Học phí:</strong>{" "}
                          Miễn phí (0đ)
                        </div>
                        <div className="rounded-lg bg-white/85 px-2.5 py-1.5 border border-blue-100">
                          <strong className="text-blue-800">2. Điền thông tin:</strong>{" "}
                          Họ tên, SĐT, Gmail
                        </div>
                        <div className="rounded-lg bg-white/85 px-2.5 py-1.5 border border-blue-100">
                          <strong className="text-blue-800">3. Vào lớp ngay:</strong>{" "}
                          Cấp TK &amp; mở đề (3 lượt/bài)
                        </div>
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
                        <div className="rounded-lg bg-white/85 px-2.5 py-1.5 border border-blue-100">
                          <strong className="text-blue-800">1. Xem gói lớp:</strong>{" "}
                          {formatMaterialPriceVnd(selectedClassPrice)}
                        </div>
                        <div className="rounded-lg bg-white/85 px-2.5 py-1.5 border border-blue-100">
                          <strong className="text-blue-800">2. Chuyển khoản / Nhắn CSKH:</strong>{" "}
                          Zalo ({zalo.digits}) hoặc Messenger
                        </div>
                        <div className="rounded-lg bg-white/85 px-2.5 py-1.5 border border-blue-100">
                          <strong className="text-blue-800">3. Duyệt tự động:</strong>{" "}
                          Xác nhận là vào lớp &amp; mở đề ngay
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Tài liệu học tập của lớp */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
                        <FileText className="h-4 w-4 text-blue-700" />
                        <span>
                          Tài liệu học tập trong lớp (
                          {selectedClass.materials.length})
                        </span>
                      </h4>
                    </div>

                    {selectedClass.materials.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                        Chưa có tài liệu học tập riêng được liệt kê cho lớp này.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedClass.materials.map((mat) => {
                          const meta = MATERIAL_KIND_META[mat.kind];
                          return (
                            <div
                              key={mat.id}
                              data-testid={`class-material-item-${mat.id}`}
                              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
                                  {renderMaterialIcon(mat.kind, "h-4 w-4")}
                                </div>
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeCls}`}
                                    >
                                      {meta.shortLabel}
                                    </span>
                                    {mat.formatLabel && (
                                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                        {mat.formatLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-sm font-bold text-slate-900">
                                    {mat.title}
                                  </div>
                                  {mat.description && (
                                    <p className="text-xs leading-relaxed text-slate-600">
                                      {mat.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                                <Lock className="h-3 w-3 text-slate-400" />
                                <span>Chỉ xem</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Học liệu & Bộ đề đang có trong lớp */}
                  <section className="space-y-3 border-t border-slate-200 pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
                        <BookOpenCheck className="h-4 w-4 text-indigo-700" />
                        <span>
                          Bộ đề &amp; Bài ôn tập trong lớp (
                          {selectedClass.examPreviews.length})
                        </span>
                      </h4>
                    </div>

                    {selectedClass.examPreviews.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                        Chưa có bộ đề ôn tập hay bài kiểm tra nào được công bố trong lớp này.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedClass.examPreviews.map((ex) => {
                          const revealMeta = getRevealModeMeta(ex.revealMode);
                          const formatBadge = getSourceFormatLabel(
                            ex.sourceFileType
                          );
                          return (
                            <div
                              key={ex.id}
                              data-testid={`class-exam-preview-${ex.id}`}
                              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                            >
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${revealMeta.badgeTone}`}
                                  >
                                    {revealMeta.shortLabel}
                                  </span>
                                  {ex.isMiniTest && (
                                    <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                      <Zap className="h-2.5 w-2.5" />
                                      Mini Test
                                    </span>
                                  )}
                                  {formatBadge && (
                                    <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                                      Nguồn: {formatBadge}
                                    </span>
                                  )}
                                  <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                                    {ex.language}
                                  </span>
                                </div>

                                <div className="text-sm font-bold text-slate-900">
                                  {ex.title}
                                </div>

                                {ex.description && (
                                  <p className="text-xs leading-relaxed text-slate-600">
                                    {ex.description}
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                                  <span>
                                    <strong>{ex.questionCount}</strong> câu hỏi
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
                                            className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700"
                                          >
                                            {getSectionTypeViLabel(sec.type)}
                                          </span>
                                        ))}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                                <Lock className="h-3 w-3 text-slate-400" />
                                <span>Nội bộ lớp</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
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

                  {isSelectedClassFree ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-extrabold text-slate-900">
                          Đăng ký vào lớp miễn phí {selectedClass.code}
                        </div>
                        <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
                          Miễn phí
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        Mở ngay{" "}
                        <strong>
                          {selectedClass.materials.length} tài liệu học tập
                        </strong>{" "}
                        và{" "}
                        <strong>
                          {selectedClass.examPreviews.length} bộ đề &amp; bài ôn tập
                        </strong>{" "}
                        thuộc lớp <strong>{selectedClass.name}</strong> (3 lượt làm
                        bài/bài). Không cần chuyển khoản hay quét mã QR.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-extrabold text-slate-900">
                          Đăng ký gói học phần {selectedClass.code}
                        </div>
                        <span className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-extrabold text-white">
                          {orderType === "BUNDLE_2_MODULES"
                            ? formatMaterialPriceVnd(bundleDefaultPrice)
                            : formatMaterialPriceVnd(selectedClassPrice)}
                        </span>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOrderType("SINGLE_MODULE");
                            setExtraClassId("");
                            setDuplicateNotice(null);
                          }}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                            orderType === "SINGLE_MODULE"
                              ? "border-blue-600 bg-blue-50 text-blue-900 font-bold"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          <div>1 học phần ({selectedClass.code})</div>
                          <div className="text-[11px] font-extrabold text-amber-700">
                            {formatMaterialPriceVnd(selectedClassPrice)} · 3 lượt/bài
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setOrderType("BUNDLE_2_MODULES");
                            setDuplicateNotice(null);
                          }}
                          disabled={saleModules.filter((c) => c.id !== selectedClass.id).length === 0}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition disabled:opacity-50 ${
                            orderType === "BUNDLE_2_MODULES"
                              ? "border-emerald-600 bg-emerald-50 text-emerald-900 font-bold"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          <div>Combo 2 học phần</div>
                          <div className="text-[11px] font-extrabold text-emerald-700">
                            {formatMaterialPriceVnd(bundleDefaultPrice)} · 3 lượt mỗi học phần
                          </div>
                        </button>
                      </div>

                      {orderType === "BUNDLE_2_MODULES" && (
                        <div className="pt-1">
                          <label className="mb-1 block text-xs font-semibold text-slate-700">
                            Chọn học phần thứ 2 trong combo *
                          </label>
                          <select
                            value={extraClassId}
                            onChange={(e) => {
                              setExtraClassId(e.target.value);
                              if (fieldErrors.extraClassId) {
                                setFieldErrors((prev) => ({ ...prev, extraClassId: undefined }));
                              }
                            }}
                            required
                            className={`w-full rounded-xl border bg-white px-3 py-2 text-xs outline-none ${
                              fieldErrors.extraClassId
                                ? "border-red-500 focus:border-red-600"
                                : "border-slate-300 focus:border-emerald-600"
                            }`}
                          >
                            <option value="">-- Chọn học phần thứ 2 --</option>
                            {saleModules
                              .filter((c) => c.id !== selectedClass.id)
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.code} — {c.name} ({c.examPreviews.length} bài)
                                </option>
                              ))}
                          </select>
                          {fieldErrors.extraClassId && (
                            <p
                              role="alert"
                              className="mt-1 text-[11px] font-medium text-red-600"
                            >
                              {fieldErrors.extraClassId}
                            </p>
                          )}
                        </div>
                      )}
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
                          {isSelectedClassFree ? "Vào lớp miễn phí" : "Tiếp tục"}
                        </strong>
                        .
                      </div>
                    ) : isSelectedClassFree ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs leading-relaxed text-emerald-950">
                        <strong>Vào lớp miễn phí ngay:</strong> Điền đủ{" "}
                        <strong>Họ tên, Số điện thoại, Gmail</strong> rồi bấm{" "}
                        <strong>Vào lớp miễn phí</strong> — không hiện mã QR, không qua bước thanh toán. Hệ thống tự tạo tài khoản vào lớp (3 lượt/bài) và gửi mật khẩu tạm qua Gmail bạn đã nhập.
                      </div>
                    ) : (
                      <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs leading-relaxed text-blue-950">
                        <strong>Bước 1 — Nhập thông tin liên hệ:</strong> Điền đủ{" "}
                        <strong>Họ tên, Số điện thoại, Gmail</strong> rồi bấm{" "}
                        <strong>Tiếp tục</strong> để lưu đơn và nhận mã QR VietQR. Sau khi chuyển khoản đúng nội dung, hệ thống tự duyệt và gửi tài khoản kèm mật khẩu tạm qua Gmail bạn đã nhập.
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
                          placeholder="VD: Nguyễn Văn An"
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
                          placeholder="VD: sinhvien@gmail.com"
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

                  <TurnstileWidget
                    onTokenChange={setTurnstileToken}
                    resetSignal={turnstileReset}
                  />
                </form>
              )}

              {modalView === "success" && createdOrder && (
                <div data-testid="material-order-success" className="space-y-4">
                  <OrderCheckoutPanel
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
                    {selectedClass.materialPurchaseEnabled &&
                    (selectedClass.materials.length > 0 ||
                      selectedClass.examPreviews.length > 0) ? (
                      <span>
                        Gói tài liệu lớp{" "}
                        <strong className="text-slate-900">
                          {selectedClass.code}
                        </strong>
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
                        Lớp{" "}
                        <strong className="text-slate-900">
                          {selectedClass.code}
                        </strong>{" "}
                        chưa có bài ôn tập/tài liệu công khai — tạm chưa mở bán.
                      </span>
                    ) : (
                      <span>Tài liệu chỉ dành cho học viên đã tham gia lớp.</span>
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
                    {selectedClass.materialPurchaseEnabled &&
                      (selectedClass.materials.length > 0 ||
                        selectedClass.examPreviews.length > 0) && (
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
                          {isSelectedClassFree
                            ? "Vào lớp miễn phí"
                            : "Đăng ký vào lớp & Mua tài liệu"}
                        </span>
                      </button>
                    )}
                  </div>
                </>
              )}

              {modalView === "purchase" && (
                <>
                  <span className="text-[11px] text-slate-500">
                    {isSelectedClassFree
                      ? "Bấm Vào lớp miễn phí để vào lớp ngay, không cần chuyển khoản hay quét mã QR."
                      : "Bấm Tiếp tục để lưu thông tin đơn và hiện mã QR VietQR thanh toán."}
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
                            ? "Đang vào lớp miễn phí..."
                            : "Đang tạo đơn & mã QR..."
                          : isSelectedClassFree
                          ? "Vào lớp miễn phí"
                          : "Tiếp tục →"}
                      </span>
                    </button>
                  </div>
                </>
              )}

              {modalView === "success" && (
                <>
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    {createdOrder?.isFreeEnrollment || createdOrder?.amountVnd === 0
                      ? "Đã mở quyền vào lớp miễn phí (3 lượt làm bài/bài)."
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
