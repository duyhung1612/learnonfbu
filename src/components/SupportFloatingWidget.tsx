"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Headset,
  Loader2,
  MessageSquareText,
  Send,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import { formatMaterialPriceVnd, isFreeMaterialPrice } from "@/lib/class-materials";
import {
  buildClassPurchaseChatTemplate,
  buildTransferMemoSuggestion,
  isCskhVisibleOnPath,
  resolveMessengerChatHref,
  resolveZaloChatHref,
  type SupportClassOption,
  type SupportContactConfig,
} from "@/lib/cskh";
import { AnimatedModal, UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { IS_TURNSTILE_CLIENT_ENABLED, TurnstileWidget } from "./TurnstileWidget";
import { useToast } from "./ToastProvider";
import { useMobileResultLite } from "@/lib/use-mobile-result-lite";
import { doesRectHitPageContent } from "@/lib/pet-motion";
import { shouldHidePrimaryNavbar } from "./NavbarClient";

type SupportTopicValue = "CLASS_PURCHASE" | "ACCOUNT_HELP" | "GENERAL";

function MessengerBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.145 2 11.243c0 2.912 1.448 5.51 3.713 7.21V22l3.404-1.868c.906.251 1.868.387 2.883.387 5.523 0 10-4.145 10-9.243C22 6.145 17.523 2 12 2zm.993 12.444l-2.548-2.717-4.97 2.717 5.468-5.805 2.611 2.717 4.907-2.717-5.468 5.805z" />
    </svg>
  );
}

function ZaloBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={className}
    >
      <path
        fill="currentColor"
        d="M24 4C12.95 4 4 12.16 4 22.22c0 5.69 2.86 10.77 7.35 14.12l-1.93 6.84a1 1 0 0 0 1.44 1.15l7.57-3.95c1.79.48 3.66.74 5.57.74 11.05 0 20-8.16 20-18.22C44 12.16 35.05 4 24 4z"
      />
      <text
        x="24"
        y="27"
        textAnchor="middle"
        fill="#0068FF"
        fontSize="13"
        fontWeight="900"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        Zalo
      </text>
    </svg>
  );
}

interface CreatedSupportTicket {
  ticketCode: string;
  orderCode: string | null;
  classCode: string | null;
  className: string | null;
  amountVnd: number | null;
  paymentNote: string | null;
  senderName: string;
  senderContact: string;
  studentCode: string | null;
  message: string;
}

export function SupportFloatingWidget({
  config,
  classOptions,
  currentUser,
}: {
  config: SupportContactConfig;
  classOptions: SupportClassOption[];
  currentUser: {
    fullName: string;
    username: string;
    role: string;
  } | null;
}) {
  const pathname = usePathname() || "";
  const isMobileResultLite = useMobileResultLite(pathname);
  const { showToast } = useToast();

  const [dockOpen, setDockOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [cskhOverContent, setCskhOverContent] = useState(false);
  const dockContainerRef = useRef<HTMLDivElement>(null);
  const mobileOverlayRef = useRef<HTMLDivElement>(null);
  const prevPathnameRef = useRef(pathname);
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Form state cho hộp thoại "Nhắn tin" CSKH trên web
  const [topic, setTopic] = useState<SupportTopicValue>("CLASS_PURCHASE");
  const purchasableClasses = useMemo(
    () => classOptions.filter((c) => c.materialPurchaseEnabled),
    [classOptions]
  );
  const [selectedClassId, setSelectedClassId] = useState<string>(
    () => purchasableClasses[0]?.id ?? classOptions[0]?.id ?? ""
  );
  const [senderName, setSenderName] = useState(currentUser?.fullName ?? "");
  const [senderContact, setSenderContact] = useState("");
  const [studentCode, setStudentCode] = useState(
    currentUser?.role === "STUDENT" ? currentUser.username : ""
  );
  const [messageText, setMessageText] = useState("");
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [createdTicket, setCreatedTicket] =
    useState<CreatedSupportTicket | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);

  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDockOpen(false);
      }
    }
    function handleToggle() {
      setDockOpen((prev) => !prev);
    }
    function handleOpenModalEvent() {
      const latestUser = currentUserRef.current;
      setTopic("ACCOUNT_HELP");
      setSenderName((prev) => prev || latestUser?.fullName || "");
      setStudentCode(
        (prev) =>
          prev || (latestUser?.role === "STUDENT" ? latestUser.username : "")
      );
      setFormError("");
      setCreatedTicket(null);
      setDockOpen(false);
      setModalOpen(true);
    }
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        (target instanceof Element &&
          target.closest('[data-testid="cskh-mobile-toggle-btn"]')) ||
        dockContainerRef.current?.contains(target) ||
        mobileOverlayRef.current?.contains(target)
      ) {
        return;
      }
      setDockOpen(false);
    }
    window.addEventListener("keydown", handleEsc);
    window.addEventListener("fbu-cskh-toggle", handleToggle);
    window.addEventListener("fbu-cskh-open-modal", handleOpenModalEvent);
    document.addEventListener("mousedown", handleOutside);
    return () => {
      window.removeEventListener("keydown", handleEsc);
      window.removeEventListener("fbu-cskh-toggle", handleToggle);
      window.removeEventListener("fbu-cskh-open-modal", handleOpenModalEvent);
      document.removeEventListener("mousedown", handleOutside);
    };
  }, []);

  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      setDockOpen(false);
    }
  }, [pathname]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("fbu-cskh-state", { detail: { open: dockOpen } })
    );
  }, [dockOpen]);

  // Phát hiện khi nút CSKH nổi (desktop) đè lên nút/thẻ/cột điểm lúc cuộn giữa trang -> thu gọn & mờ nhẹ để không che nội dung, vẫn bấm mở được
  useEffect(() => {
    if (typeof window === "undefined") return;
    let rafId: number | null = null;
    const checkOverlap = () => {
      rafId = null;
      if (dockOpen || window.innerWidth < 1024) {
        setCskhOverContent(false);
        return;
      }
      // Đo theo vùng kích thước đầy đủ cố định ở góc dưới phải để tránh nhấp nháy khi nút thu gọn/phóng to
      const vw = window.innerWidth || 0;
      const vh = window.innerHeight || 0;
      const hit = doesRectHitPageContent(
        {
          x: Math.max(0, vw - 140),
          y: Math.max(0, vh - 76),
          w: 128,
          h: 64,
        },
        { ignoreSelfSelector: '[data-testid="cskh-floating-widget"]' }
      );
      setCskhOverContent(hit);
    };
    const scheduleCheck = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(checkOverlap);
    };
    const t1 = window.setTimeout(checkOverlap, 150);
    const t2 = window.setTimeout(checkOverlap, 550);
    const observer =
      typeof MutationObserver !== "undefined" && document.body
        ? new MutationObserver(scheduleCheck)
        : null;
    observer?.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: false,
    });
    window.addEventListener("scroll", scheduleCheck, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", scheduleCheck, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      observer?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleCheck, true);
      window.removeEventListener("resize", scheduleCheck);
    };
  }, [dockOpen, pathname]);

  if (!config.enabled || !isCskhVisibleOnPath(pathname)) {
    return null;
  }

  const messenger = resolveMessengerChatHref(config.messengerUrl);
  const zalo = resolveZaloChatHref(config.zaloPhone);
  const selectedClass =
    classOptions.find((c) => c.id === selectedClassId) ?? null;
  const isSelectedClassFree =
    Boolean(selectedClass) && isFreeMaterialPrice(selectedClass?.materialPrice);
  const resolvedBankNote =
    selectedClass?.materialPaymentNote?.trim() || config.bankInfo?.trim() || "";
  const isStaffPreview =
    currentUser?.role === "ADMIN" || currentUser?.role === "TEACHER";

  async function copyText(key: string, text: string, successLabel: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(successLabel, "ok");
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      showToast("Không thể sao chép tự động, bạn hãy bôi đen copy giúp nhé.", "warn");
    }
  }

  function openMessageDialog(presetTopic?: SupportTopicValue) {
    if (presetTopic) setTopic(presetTopic);
    if (!selectedClassId && (purchasableClasses[0]?.id || classOptions[0]?.id)) {
      setSelectedClassId(purchasableClasses[0]?.id ?? classOptions[0]?.id ?? "");
    }
    setSenderName((prev) => prev || currentUser?.fullName || "");
    setStudentCode((prev) =>
      prev || (currentUser?.role === "STUDENT" ? currentUser.username : "")
    );
    setFormError("");
    setCreatedTicket(null);
    setDockOpen(false);
    setModalOpen(true);
  }

  function handleFillTemplate() {
    if (topic === "CLASS_PURCHASE" && selectedClass) {
      setMessageText(
        buildClassPurchaseChatTemplate({
          classCode: selectedClass.code,
          className: selectedClass.name,
          price: selectedClass.materialPrice,
          buyerName: senderName,
          studentCode,
          paymentConfirmed,
        })
      );
      return;
    }
    if (topic === "ACCOUNT_HELP") {
      setMessageText(
        `Nhờ CSKH hỗ trợ duyệt tài khoản / xếp lớp giúp em.\n- MSV: ${
          studentCode || "..."
        }\n- Lớp mong muốn: ${selectedClass?.code || "..."}`
      );
      return;
    }
    setMessageText("Chào CSKH Learn on FBU, em cần hỗ trợ vấn đề: ");
  }

  async function handleSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (IS_TURNSTILE_CLIENT_ENABLED && !turnstileToken) {
      setFormError("Vui lòng hoàn tất xác minh bảo mật trước khi gửi.");
      return;
    }

    setFormError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic,
          classId:
            topic === "CLASS_PURCHASE" || selectedClassId
              ? selectedClassId || null
              : null,
          senderName,
          senderContact,
          studentCode: studentCode || null,
          message: messageText,
          channel: "WEB",
          paymentConfirmed:
            topic === "CLASS_PURCHASE" && !isSelectedClassFree
              ? paymentConfirmed
              : false,
          turnstileToken,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setFormError(
          data?.error || "Không thể gửi tin nhắn CSKH. Vui lòng thử lại."
        );
        setTurnstileReset((k) => k + 1);
        return;
      }

      setCreatedTicket({
        ticketCode: data.ticket.ticketCode,
        orderCode: data.ticket.orderCode ?? null,
        classCode: data.ticket.classCode ?? null,
        className: data.ticket.className ?? null,
        amountVnd: data.ticket.amountVnd ?? null,
        paymentNote: data.ticket.paymentNote ?? null,
        senderName,
        senderContact,
        studentCode: studentCode || null,
        message: messageText,
      });
      setMessageText("");
      setPaymentConfirmed(false);
      setTurnstileReset((k) => k + 1);
      showToast(data.message || "Đã gửi tin nhắn CSKH thành công!", "ok");
    } catch {
      setFormError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
      setTurnstileReset((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOpenExternalWithTemplate(kind: "messenger" | "zalo") {
    const template = createdTicket
      ? buildClassPurchaseChatTemplate({
          classCode: createdTicket.classCode || selectedClass?.code || "Learn on FBU",
          className: createdTicket.className,
          price: createdTicket.amountVnd,
          orderCode: createdTicket.orderCode || createdTicket.ticketCode,
          buyerName: createdTicket.senderName,
          studentCode: createdTicket.studentCode,
          paymentConfirmed: true,
        })
      : messageText.trim() ||
        buildClassPurchaseChatTemplate({
          classCode: selectedClass?.code || "Learn on FBU",
          className: selectedClass?.name,
          price: selectedClass?.materialPrice,
          buyerName: senderName,
          studentCode,
          paymentConfirmed,
        });

    try {
      await navigator.clipboard.writeText(template);
      showToast(
        kind === "messenger"
          ? "Đã copy sẵn nội dung — hãy dán (Ctrl+V) vào Messenger!"
          : `Đã copy sẵn nội dung — hãy dán vào Zalo (${zalo.digits})!`,
        "ok"
      );
    } catch {
      // ignore clipboard restrictions
    }

    window.open(
      kind === "messenger" ? messenger.chatHref : zalo.zaloHref,
      "_blank",
      "noopener,noreferrer"
    );
  }

  const speedDialItems = [
    {
      key: "messenger",
      label: "Messenger",
      sublabel: "Facebook CSKH",
      tone: "bg-gradient-to-br from-[#0099FF] via-[#0084FF] to-[#A033FF] text-white shadow-blue-500/30",
      badgeTone: "border-blue-200 bg-white text-slate-900",
      href: messenger.chatHref,
      icon: <MessengerBrandIcon className="h-5 w-5" />,
    },
    {
      key: "zalo",
      label: "Zalo CSKH",
      sublabel: zalo.digits,
      tone: "bg-[#0068FF] text-white shadow-sky-500/30",
      badgeTone: "border-sky-200 bg-white text-slate-900",
      href: zalo.zaloHref,
      icon: <ZaloBrandIcon className="h-6 w-6 text-white" />,
    },
    {
      key: "message",
      label: "Nhắn tin ngay",
      sublabel: "Gửi về hệ thống & Mua lớp",
      tone: "bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-emerald-500/30",
      badgeTone: "border-emerald-200 bg-white text-slate-900",
      icon: <MessageSquareText className="h-5 w-5" />,
    },
  ];

  const hasMobileBottomNav = !shouldHidePrimaryNavbar(pathname);

  const renderSpeedDialPanel = (mobileAuthTopLeft = false) => (
    <motion.div
      initial={{ opacity: 0, y: mobileAuthTopLeft || hasMobileBottomNav ? -8 : 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: mobileAuthTopLeft || hasMobileBottomNav ? -8 : 10, scale: 0.96 }}
      transition={{ duration: 0.2, ease: UX_EASE }}
      className={`pointer-events-auto flex max-h-[calc(100dvh-110px)] flex-col gap-2 overflow-y-auto p-1 ${
        mobileAuthTopLeft ? "items-start" : "items-end"
      }`}
    >
      {isStaffPreview && (
        <div className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[10px] font-bold text-amber-800 shadow-xs">
          Xem trước nút CSKH của trang công khai
        </div>
      )}

      {speedDialItems.map((item, idx) => {
        const iconNode = item.href ? (
          <a
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`cskh-btn-${item.key}`}
            aria-label={`${item.label} (${item.sublabel})`}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg transition-transform duration-150 hover:scale-108 active:scale-95 ${item.tone}`}
          >
            {item.icon}
          </a>
        ) : (
          <button
            type="button"
            data-testid="cskh-btn-message"
            onClick={() => openMessageDialog("CLASS_PURCHASE")}
            aria-label="Mở hộp thoại nhắn tin CSKH"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg transition-transform duration-150 hover:scale-108 active:scale-95 ${item.tone}`}
          >
            {item.icon}
          </button>
        );

        const labelCard = (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 shadow-md ${
              mobileAuthTopLeft ? "text-left" : "text-right"
            } ${item.badgeTone}`}
          >
            <div>
              <div className="text-xs font-extrabold leading-tight text-slate-900">
                {item.label}
              </div>
              <div className="fbu-cskh-sublabel text-[11px] font-semibold text-slate-600">
                {item.sublabel}
              </div>
            </div>

            {item.key === "zalo" && (
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "zalo-phone",
                    zalo.digits,
                    `Đã sao chép số Zalo ${zalo.digits}`
                  )
                }
                title="Sao chép số Zalo"
                aria-label="Sao chép số Zalo"
                className="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 transition hover:bg-blue-50 hover:text-blue-700"
              >
                {copiedKey === "zalo-phone" ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            )}
          </div>
        );

        return (
          <motion.div
            key={item.key}
            initial={{ opacity: 0, x: mobileAuthTopLeft ? -14 : 14, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: mobileAuthTopLeft ? -14 : 14, scale: 0.9 }}
            transition={{
              duration: 0.22,
              delay: (speedDialItems.length - 1 - idx) * 0.045,
              ease: UX_SPRING,
            }}
            className="flex items-center gap-2.5"
          >
            {mobileAuthTopLeft ? (
              <>
                {iconNode}
                {labelCard}
              </>
            ) : (
              <>
                {labelCard}
                {iconNode}
              </>
            )}
          </motion.div>
        );
      })}
    </motion.div>
  );

  return (
    <>
      {/* Điện thoại trên trang có thanh điều hướng dưới: panel CSKH thả gọn ngay dưới nút CSKH trên header */}
      {hasMobileBottomNav && (
        <div
          ref={mobileOverlayRef}
          className="no-print pointer-events-none fixed right-3 top-[4.1rem] z-50 flex max-w-[calc(100vw-24px)] flex-col items-end gap-2 lg:hidden"
        >
          <AnimatePresence>
            {dockOpen && renderSpeedDialPanel(false)}
          </AnimatePresence>
        </div>
      )}

      <div
        ref={dockContainerRef}
        data-testid="cskh-floating-widget"
        data-cskh-overlap={cskhOverContent && !dockOpen ? "true" : "false"}
        className={`no-print pointer-events-none fixed z-40 max-w-[calc(100vw-24px)] flex-col gap-2.5 transition-opacity duration-150 ${
          hasMobileBottomNav
            ? cskhOverContent && !dockOpen
              ? "hidden lg:flex lg:right-1.5 lg:bottom-1.5 lg:items-end"
              : "hidden lg:flex lg:right-4 lg:bottom-4 lg:items-end"
            : cskhOverContent && !dockOpen
            ? "flex top-3.5 left-4 items-start lg:top-auto lg:left-auto lg:bottom-1.5 lg:right-1.5 lg:items-end"
            : "flex top-3.5 left-4 items-start lg:top-auto lg:left-auto lg:bottom-4 lg:right-4 lg:items-end"
        }`}
      >
        <AnimatePresence>
          {dockOpen && !hasMobileBottomNav && (
            <div className="order-2 lg:order-1">
              <div className="lg:hidden">{renderSpeedDialPanel(true)}</div>
              <div className="hidden lg:block">{renderSpeedDialPanel(false)}</div>
            </div>
          )}
          {dockOpen && hasMobileBottomNav && renderSpeedDialPanel(false)}
        </AnimatePresence>

        {/* Nút chính CSKH với hiệu ứng nổi & pulse tinh tế */}
        <div
          className={`pointer-events-auto relative flex items-center gap-2 ${
            hasMobileBottomNav ? "" : "order-1 lg:order-2"
          }`}
        >
          {!dockOpen && !isMobileResultLite && (
            <span
              aria-hidden="true"
              className="fbu-cskh-pulse pointer-events-none absolute inset-0 rounded-full bg-blue-500/35"
            />
          )}

          <button
            type="button"
            data-testid="cskh-toggle-btn"
            onClick={() => setDockOpen((prev) => !prev)}
            aria-expanded={dockOpen}
            aria-label={dockOpen ? "Đóng menu CSKH" : "Mở hỗ trợ CSKH: Messenger, Zalo, Nhắn tin"}
            title="Hỗ trợ CSKH · Mua lớp · Messenger & Zalo"
            className={`group relative inline-flex items-center gap-1.5 rounded-full text-xs font-extrabold text-white ${
              hasMobileBottomNav
                ? cskhOverContent && !dockOpen
                  ? "h-8 w-8 justify-center px-0 lg:hover:w-auto lg:hover:px-3.5 lg:hover:py-2"
                  : "px-3.5 py-2.5"
                : cskhOverContent && !dockOpen
                ? "h-9 px-2.5 lg:h-8 lg:w-8 lg:justify-center lg:px-0 lg:hover:w-auto lg:hover:px-3.5"
                : "h-9 px-2.5 lg:h-auto lg:gap-2 lg:px-3.5 lg:py-2.5"
            } ${
              cskhOverContent && !dockOpen
                ? "lg:opacity-25 lg:hover:opacity-100 lg:focus-visible:opacity-100"
                : "opacity-100"
            } ${
              isMobileResultLite ? "shadow-sm" : "shadow-xl transition-all duration-200 hover:scale-105 active:scale-95"
            } ${
              dockOpen
                ? "bg-slate-800 hover:bg-slate-900"
                : `${
                    isMobileResultLite || cskhOverContent ? "" : "fbu-cskh-float "
                  }bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 hover:from-blue-800 hover:to-indigo-700`
            }`}
          >
            {dockOpen ? (
              <X className={hasMobileBottomNav ? "h-4 w-4 shrink-0" : "h-4 w-4 shrink-0 lg:h-5 lg:w-5"} />
            ) : (
              <Headset className={hasMobileBottomNav ? "h-4 w-4 shrink-0" : "h-4 w-4 shrink-0 lg:h-4 lg:w-4"} />
            )}
            <span
              className={
                cskhOverContent && !dockOpen
                  ? hasMobileBottomNav
                    ? "hidden lg:group-hover:inline lg:group-focus-visible:inline"
                    : "inline lg:hidden lg:group-hover:inline lg:group-focus-visible:inline"
                  : hasMobileBottomNav
                  ? "hidden sm:inline"
                  : "inline"
              }
            >
              {dockOpen ? "Thu gọn" : "CSKH"}
            </span>
          </button>
        </div>
      </div>

      {/* Modal Nhắn tin CSKH & Mua lớp trực tiếp trên web */}
      <AnimatedModal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        maxWidthClass="max-w-xl"
        zIndexClass="z-[110]"
        panelClassName="p-0 overflow-hidden flex flex-col"
      >
        <div className="flex max-h-[88vh] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                <Headset className="h-3.5 w-3.5" />
                <span>{config.displayName}</span>
              </div>
              <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">
                Nhắn tin CSKH &amp; Đăng ký mua lớp
              </h3>
              <p className="fbu-cskh-sublabel text-xs text-slate-600">
                Tin nhắn gửi về trực tiếp cho quản trị viên. Hoặc chat nhanh qua Messenger / Zalo ({zalo.digits}).
              </p>
            </div>
            <button
              type="button"
              onClick={() => !submitting && setModalOpen(false)}
              aria-label="Đóng hộp thoại CSKH"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4 fbu-palette-scroll">
            {/* Thanh liên kết nhanh Messenger & Zalo ở đầu modal */}
            <div className="grid gap-2 sm:grid-cols-2">
              <a
                href={messenger.chatHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs transition hover:bg-blue-100/70"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#0099FF] to-[#A033FF] text-white">
                    <MessengerBrandIcon className="h-4 w-4" />
                  </span>
                  <span>
                    <strong className="block text-slate-900">Chat Messenger</strong>
                    <span className="fbu-cskh-sublabel text-[11px] font-medium text-slate-600">
                      fb.com/nguyendhung.1612
                    </span>
                  </span>
                </span>
                <span className="font-bold text-blue-700">Mở →</span>
              </a>

              <a
                href={zalo.zaloHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs transition hover:bg-sky-100/70"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0068FF] text-white">
                    <ZaloBrandIcon className="h-5 w-5" />
                  </span>
                  <span>
                    <strong className="block text-slate-900">Chat Zalo</strong>
                    <span className="fbu-cskh-sublabel font-mono text-[11px] font-medium text-slate-600">
                      {zalo.digits}
                    </span>
                  </span>
                </span>
                <span className="font-bold text-sky-700">Mở →</span>
              </a>
            </div>

            {createdTicket ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900">
                      Đã gửi dữ liệu về hệ thống CSKH thành công!
                    </h4>
                    <p className="text-xs text-slate-600">
                      Mã CSKH:{" "}
                      <strong className="font-mono text-emerald-800">
                        {createdTicket.ticketCode}
                      </strong>
                      {createdTicket.orderCode && (
                        <>
                          {" "}
                          · Mã đơn lớp:{" "}
                          <strong className="font-mono text-blue-700">
                            {createdTicket.orderCode}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {createdTicket.classCode && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3 text-xs text-slate-700 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Lớp đăng ký: <strong>{createdTicket.classCode}</strong>
                      </span>
                      <span className="rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-amber-900">
                        {formatMaterialPriceVnd(createdTicket.amountVnd)}
                      </span>
                    </div>
                    {!isFreeMaterialPrice(createdTicket.amountVnd) && (
                      <div>
                        Cú pháp chuyển khoản gợi ý:{" "}
                        <strong className="font-mono text-blue-700">
                          {buildTransferMemoSuggestion({
                            orderCode: createdTicket.orderCode || createdTicket.ticketCode,
                            studentCode: createdTicket.studentCode,
                            classCode: createdTicket.classCode,
                          })}
                        </strong>
                      </div>
                    )}
                    {!isFreeMaterialPrice(createdTicket.amountVnd) && createdTicket.paymentNote && (
                      <div className="border-t border-slate-100 pt-1.5 text-[11px] text-slate-600 whitespace-pre-line">
                        {createdTicket.paymentNote}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleOpenExternalWithTemplate("messenger")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0084FF] px-3 py-2 text-xs font-bold text-white hover:brightness-110"
                  >
                    <MessengerBrandIcon className="h-4 w-4" />
                    <span>Copy &amp; gửi bill qua Messenger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenExternalWithTemplate("zalo")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0068FF] px-3 py-2 text-xs font-bold text-white hover:brightness-110"
                  >
                    <ZaloBrandIcon className="h-4 w-4" />
                    <span>Copy &amp; gửi bill qua Zalo</span>
                  </button>
                </div>
              </div>
            ) : (
              <form
                id="cskh-support-form"
                onSubmit={handleSubmitTicket}
                className="space-y-3.5"
              >
                {/* Chọn loại yêu cầu */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: "CLASS_PURCHASE", label: "Mua lớp / Tài liệu" },
                      { key: "ACCOUNT_HELP", label: "Hỗ trợ duyệt TK / Lớp" },
                      { key: "GENERAL", label: "Nhắn CSKH khác" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setTopic(tab.key)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                        topic === tab.key
                          ? "bg-blue-700 text-white shadow-xs"
                          : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Chọn lớp nếu là mua lớp / hỏi lớp */}
                {classOptions.length > 0 && topic === "CLASS_PURCHASE" && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
                    <label className="block text-xs font-bold text-slate-800">
                      Chọn lớp muốn mua / đăng ký vào học *
                    </label>
                    <AnimatedSelect
                      ariaLabel="Chọn lớp muốn mua hoặc đăng ký vào học"
                      size="sm"
                      wrapLabel
                      value={selectedClassId}
                      onChange={(nextId) => {
                        setSelectedClassId(nextId);
                        const nextCls = classOptions.find((c) => c.id === nextId);
                        if (nextCls && isFreeMaterialPrice(nextCls.materialPrice)) {
                          setPaymentConfirmed(false);
                        }
                      }}
                      buttonClassName="border-amber-300"
                      options={classOptions.map((c) => ({
                        value: c.id,
                        label: `${c.code} — ${c.name} (${formatMaterialPriceVnd(c.materialPrice)})`,
                      }))}
                    />

                    {selectedClass && (
                      <div className="rounded-lg border border-amber-200/80 bg-white p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            {`Học phí / Giá lớp ${selectedClass.code}:`}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-extrabold text-white ${
                              isSelectedClassFree ? "bg-emerald-600" : "bg-amber-500"
                            }`}
                          >
                            <ShoppingBag className="h-3 w-3" />
                            {formatMaterialPriceVnd(selectedClass.materialPrice)}
                          </span>
                        </div>
                        {isSelectedClassFree ? (
                          <div className="text-[11px] text-emerald-700 border-t border-slate-100 pt-1">
                            Lớp miễn phí — không cần chuyển khoản. Yêu cầu sẽ ở trạng thái chờ Admin hoặc giảng viên duyệt.
                          </div>
                        ) : resolvedBankNote ? (
                          <div className="text-[11px] text-slate-600 whitespace-pre-line border-t border-slate-100 pt-1">
                            {resolvedBankNote}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            Chuyển khoản theo hướng dẫn từ CSKH qua Zalo ({zalo.digits}) hoặc Messenger để được duyệt vào lớp ngay.
                          </div>
                        )}
                      </div>
                    )}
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

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Họ và tên *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="VD: Nguyễn Văn A"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      SĐT / Zalo / Facebook liên hệ *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={senderContact}
                      onChange={(e) => setSenderContact(e.target.value)}
                      placeholder="SĐT Zalo hoặc link FB"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Mã sinh viên (MSV — điền để hỗ trợ tra cứu nhanh)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder={isStaffPreview ? "Mã GV / MSV (nếu có)" : "VD: 23548xxxxx"}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      Nội dung tin nhắn *
                    </label>
                    <button
                      type="button"
                      onClick={handleFillTemplate}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Điền nhanh mẫu tin</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    required
                    minLength={4}
                    maxLength={1000}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Mô tả ngắn vấn đề của bạn…"
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none focus:border-blue-600"
                  />
                </div>

                {topic === "CLASS_PURCHASE" && !isSelectedClassFree && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900">
                    <input
                      type="checkbox"
                      checked={paymentConfirmed}
                      onChange={(e) => setPaymentConfirmed(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span>Em đã chuyển khoản cho gói lớp này (nhờ kiểm tra &amp; duyệt vào lớp)</span>
                  </label>
                )}

                <TurnstileWidget
                  onTokenChange={setTurnstileToken}
                  resetSignal={turnstileReset}
                />
              </form>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
            <span className="text-[11px] text-slate-500">
              Dữ liệu gửi về Admin &amp; Giảng viên lớp phụ trách.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Đóng
              </button>
              {!createdTicket && (
                <button
                  type="submit"
                  form="cskh-support-form"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>{submitting ? "Đang gửi..." : "Gửi tin về hệ thống"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </AnimatedModal>
    </>
  );
}
