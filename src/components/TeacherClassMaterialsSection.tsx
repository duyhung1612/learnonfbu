"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { MaterialKind, MaterialOrderStatus } from "@prisma/client";
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Plus,
  Receipt,
  Save,
  ShoppingBag,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  formatMaterialPriceVnd,
  MATERIAL_KIND_META,
  MATERIAL_KIND_OPTIONS,
  MATERIAL_ORDER_STATUS_META,
} from "@/lib/class-materials";
import {
  maskDisplayName,
  maskPiiInText,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { BillPreviewModal, type BillPreviewTarget } from "./BillPreviewModal";
import { BuyerContactBadges } from "./BuyerContactBadges";
import { AnimatedSelect } from "./AnimatedSelect";
import { useToast } from "./ToastProvider";

export interface TeacherClassMaterialItem {
  id: string;
  title: string;
  description: string | null;
  kind: MaterialKind;
  formatLabel: string | null;
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
}

export interface TeacherClassMaterialOrderItem {
  id: string;
  orderCode: string;
  orderType?: string;
  paymentProvider?: string;
  primaryClassId?: string;
  primaryClassCode?: string;
  extraClassCode?: string | null;
  isExtraClassCopy?: boolean;
  buyerName: string;
  buyerContact: string;
  studentCode: string | null;
  note: string | null;
  amountVnd: number | null;
  paymentConfirmed?: boolean;
  hasBill?: boolean;
  billUrl?: string | null;
  enrolledAt?: string | null;
  status: MaterialOrderStatus;
  approvalStatus?: "PENDING" | "APPROVED" | "REJECTED";
  rejectionReason?: string | null;
  userRole?: string | null;
  isStudentEnrolled?: boolean;
  siblingConfirmedOrderCodes?: string[];
  sourceKind?: "PAYMENT" | "GOOGLE_FORM" | "ADMIN" | "WEB_PENDING" | "WEB_LEGACY" | null;
  sourceLabel?: string | null;
  attachedStaffAccount?: {
    username: string;
    fullName: string;
    role: string;
  } | null;
  createdAt: string;
}

export interface TeacherClassMaterialsTarget {
  id: string;
  code: string;
  name: string;
  materialPurchaseEnabled: boolean;
  materialPrice: number | null;
  materialPaymentNote: string | null;
  materials: TeacherClassMaterialItem[];
  materialOrders: TeacherClassMaterialOrderItem[];
}

export function TeacherClassMaterialsSection({
  cls,
  canEdit,
  highlightOrderCode = null,
  onPatchClass,
  onError,
}: {
  cls: TeacherClassMaterialsTarget;
  canEdit: boolean;
  highlightOrderCode?: string | null;
  onPatchClass: (patch: Partial<TeacherClassMaterialsTarget>) => void;
  onError: (msg: string) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask({ defaultMasked: false });
  const [previewBill, setPreviewBill] = useState<BillPreviewTarget | null>(null);

  useEffect(() => {
    if (!highlightOrderCode) return;
    const el = document.getElementById(`teacher-order-${highlightOrderCode}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightOrderCode]);

  // Cấu hình bán tài liệu của lớp
  const [purchaseEnabled, setPurchaseEnabled] = useState(
    cls.materialPurchaseEnabled
  );
  const [priceRaw, setPriceRaw] = useState(
    typeof cls.materialPrice === "number" && cls.materialPrice >= 0
      ? String(cls.materialPrice)
      : ""
  );
  const [paymentNote, setPaymentNote] = useState(
    cls.materialPaymentNote ?? ""
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Form thêm tài liệu mới
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<MaterialKind>("DOCUMENT");
  const [newFormatLabel, setNewFormatLabel] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newIsVisible, setNewIsVisible] = useState(true);
  const [addingMaterial, setAddingMaterial] = useState(false);
  const [busyMaterialId, setBusyMaterialId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  async function handleSaveMaterialSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || savingSettings) return;
    onError("");
    const parsedPrice = priceRaw.trim() ? Number(priceRaw.trim()) : null;
    if (
      parsedPrice !== null &&
      (!Number.isInteger(parsedPrice) || parsedPrice < 0)
    ) {
      onError("Giá gói tài liệu phải là số nguyên VNĐ không âm.");
      return;
    }

    setSavingSettings(true);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialPurchaseEnabled: purchaseEnabled,
          materialPrice: parsedPrice,
          materialPaymentNote: paymentNote.trim() || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể lưu cấu hình tài liệu lớp.";
        onError(msg);
        showToast(msg, "err");
        return;
      }

      onPatchClass({
        materialPurchaseEnabled: data.class.materialPurchaseEnabled,
        materialPrice: data.class.materialPrice,
        materialPaymentNote: data.class.materialPaymentNote,
      });
      showToast(`Đã lưu cấu hình tài liệu trang chủ cho lớp ${cls.code}.`, "ok");
    } catch {
      onError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleAddMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || addingMaterial) return;
    if (newTitle.trim().length < 2) {
      onError("Tên tài liệu phải có ít nhất 2 ký tự.");
      return;
    }

    onError("");
    setAddingMaterial(true);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}/materials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          kind: newKind,
          formatLabel: newFormatLabel.trim() || null,
          description: newDescription.trim() || null,
          isVisible: newIsVisible,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể thêm tài liệu vào lớp.";
        onError(msg);
        showToast(msg, "err");
        return;
      }

      onPatchClass({
        materials: [...cls.materials, data.material],
      });
      setNewTitle("");
      setNewFormatLabel("");
      setNewDescription("");
      setNewIsVisible(true);
      showToast(data.message || "Đã thêm tài liệu vào lớp.", "ok");
    } catch {
      onError("Lỗi kết nối máy chủ.");
    } finally {
      setAddingMaterial(false);
    }
  }

  async function handleToggleMaterialVisible(mat: TeacherClassMaterialItem) {
    if (!canEdit || busyMaterialId) return;
    onError("");
    setBusyMaterialId(mat.id);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}/materials`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialId: mat.id,
          isVisible: !mat.isVisible,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể cập nhật hiển thị tài liệu.";
        onError(msg);
        showToast(msg, "err");
        return;
      }

      onPatchClass({
        materials: cls.materials.map((m) =>
          m.id === mat.id ? data.material : m
        ),
      });
      showToast(
        data.material.isVisible
          ? `Đã bật hiển thị "${mat.title}" trên trang chủ.`
          : `Đã ẩn "${mat.title}" khỏi trang chủ.`,
        "ok"
      );
    } catch {
      onError("Lỗi kết nối máy chủ.");
    } finally {
      setBusyMaterialId(null);
    }
  }

  async function handleDeleteMaterial(mat: TeacherClassMaterialItem) {
    if (!canEdit || busyMaterialId) return;
    onError("");
    setBusyMaterialId(mat.id);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}/materials`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ materialId: mat.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể xóa tài liệu.";
        onError(msg);
        showToast(msg, "err");
        return;
      }

      onPatchClass({
        materials: cls.materials.filter((m) => m.id !== mat.id),
      });
      showToast(data.message || "Đã xóa tài liệu.", "ok");
    } catch {
      onError("Lỗi kết nối máy chủ.");
    } finally {
      setBusyMaterialId(null);
    }
  }

  async function handleUpdateOrderAction(
    order: TeacherClassMaterialOrderItem,
    action: "approve_and_enroll" | "confirm" | "cancel" | "reject_approval"
  ) {
    if (!canEdit || busyOrderId) return;
    onError("");
    setBusyOrderId(order.id);
    try {
      const res = await fetch(
        `/api/teacher/classes/${cls.id}/material-orders`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id, action }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể cập nhật trạng thái đơn.";
        onError(msg);
        showToast(msg, "err");
        return;
      }

      onPatchClass({
        materialOrders: cls.materialOrders.map((o) =>
          o.id === order.id
            ? {
                ...o,
                ...data.order,
                isExtraClassCopy: o.isExtraClassCopy,
              }
            : o
        ),
      });
      dispatchNotificationSummary(data?.bellSummary);
      if (action === "approve_and_enroll") {
        router.refresh();
      }
      showToast(data.message || "Đã cập nhật đơn mua tài liệu.", "ok");
    } catch {
      onError("Lỗi kết nối máy chủ.");
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <section
      data-testid="class-materials-management-section"
      className="space-y-5"
    >
      {/* 1. Cấu hình hiển thị & Mua tài liệu trên trang chủ */}
      <form
        onSubmit={handleSaveMaterialSettings}
        className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <ShoppingBag className="h-4 w-4 text-amber-600" />
            <span>
              Cài đặt nút &ldquo;Mua tài liệu của lớp này&rdquo; trên trang chủ
            </span>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={purchaseEnabled}
              onChange={(e) => setPurchaseEnabled(e.target.checked)}
              className="h-4 w-4 accent-amber-600"
            />
            <span>
              {purchaseEnabled
                ? "Đang bật nút Mua tài liệu"
                : "Đang tắt (chỉ xem danh mục)"}
            </span>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Giá vào lớp / gói tài liệu (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              max={50000000}
              step={1}
              disabled={!canEdit}
              value={priceRaw}
              onChange={(e) => setPriceRaw(e.target.value)}
              placeholder="0 = Miễn phí · Trống = Mặc định 20.000đ"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
            {priceRaw.trim() === "0" ? (
              <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                Đang đặt: Miễn phí (sinh viên gửi yêu cầu và chờ Admin/giảng viên duyệt trước khi vào lớp)
              </p>
            ) : !priceRaw.trim() ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Để trống = Mặc định đợt 20.000đ
              </p>
            ) : null}
          </div>
          <div className="sm:col-span-6">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Thông tin chuyển khoản (STK / QR) &amp; Hướng dẫn vào lớp
            </label>
            <input
              type="text"
              maxLength={1000}
              disabled={!canEdit}
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="VD: MB Bank - STK của giảng viên - NGUYEN VAN A; chuyển khoản xong nhắn Zalo để duyệt vào lớp"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={!canEdit || savingSettings}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {savingSettings ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>Lưu giá</span>
            </button>
          </div>
        </div>
      </form>

      {/* 2. Danh mục tài liệu học tập của lớp */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <FileText className="h-4 w-4 text-blue-700" />
            <span>
              Tài liệu học tập trong lớp {cls.code} ({cls.materials.length})
            </span>
          </h4>
          <span className="text-[11px] text-slate-500">
            Hiển thị ở chế độ chỉ xem khi khách nhấn vào lớp ngoài trang chủ
          </span>
        </div>

        {canEdit && (
          <form
            onSubmit={handleAddMaterial}
            className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-12"
          >
            <div className="sm:col-span-5">
              <input
                type="text"
                required
                maxLength={160}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Tên tài liệu (VD: Unit 1–5 PDF)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>
            <div className="sm:col-span-3">
              <AnimatedSelect<MaterialKind>
                ariaLabel="Loại tài liệu"
                size="sm"
                value={newKind}
                onChange={setNewKind}
                options={MATERIAL_KIND_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                }))}
              />
            </div>
            <div className="sm:col-span-4">
              <input
                type="text"
                maxLength={60}
                value={newFormatLabel}
                onChange={(e) => setNewFormatLabel(e.target.value)}
                placeholder="VD: PDF · 28 trang"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>
            <div className="sm:col-span-8">
              <input
                type="text"
                maxLength={600}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Mô tả ngắn nội dung tài liệu (tùy chọn)..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>
            <div className="sm:col-span-2 flex items-center">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={newIsVisible}
                  onChange={(e) => setNewIsVisible(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Công khai</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={addingMaterial}
                className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {addingMaterial ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Thêm</span>
              </button>
            </div>
          </form>
        )}

        {cls.materials.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
            Lớp {cls.code} chưa có tài liệu học tập riêng nào (các bộ đề đã giao ở Phần 2 vẫn được hiển thị kèm bên ngoài trang chủ).
          </div>
        ) : (
          <div className="space-y-2">
            {cls.materials.map((mat) => {
              const meta = MATERIAL_KIND_META[mat.kind];
              const busy = busyMaterialId === mat.id;
              return (
                <div
                  key={mat.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 w-full flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeCls}`}
                      >
                        {meta.shortLabel}
                      </span>
                      {mat.formatLabel && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {mat.formatLabel}
                        </span>
                      )}
                      {!mat.isVisible && (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          Đang ẩn
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-slate-900">{mat.title}</div>
                    {mat.description && (
                      <div className="text-[11px] text-slate-600">
                        {mat.description}
                      </div>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleMaterialVisible(mat)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {mat.isVisible ? (
                          <Eye className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <EyeOff className="h-3 w-3 text-slate-400" />
                        )}
                        <span>{mat.isVisible ? "Đang hiện" : "Đang ẩn"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteMaterial(mat)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Yêu cầu mua tài liệu gửi từ trang chủ */}
      <div className="space-y-2.5 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ShoppingBag className="h-4 w-4 text-amber-600" />
            <span>
              Yêu cầu mua tài liệu lớp {cls.code} ({cls.materialOrders.length})
            </span>
          </h4>
          <AdminPiiMaskToggle />
        </div>

        {cls.materialOrders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-500">
            Chưa có yêu cầu đăng ký mua tài liệu nào cho lớp {cls.code}.
          </div>
        ) : (
          <div className="space-y-2">
            {cls.materialOrders.map((order) => {
              const stMeta = MATERIAL_ORDER_STATUS_META[order.status];
              const busy = busyOrderId === order.id;
              const hasStaffAttachment = Boolean(order.attachedStaffAccount);
              const isApprovedOrEnrolled =
                order.status === "CONFIRMED" &&
                order.approvalStatus !== "PENDING" &&
                order.approvalStatus !== "REJECTED" &&
                (order.approvalStatus === "APPROVED" ||
                  Boolean(order.enrolledAt) ||
                  Boolean(order.isStudentEnrolled));
              const isEnrolledNonExtra =
                order.orderType !== "EXTRA_ATTEMPTS" &&
                Boolean(order.isStudentEnrolled);
              const canApproveOrder =
                !isApprovedOrEnrolled &&
                !isEnrolledNonExtra &&
                order.status !== "CANCELLED" &&
                order.approvalStatus !== "REJECTED" &&
                (order.status === "PENDING" ||
                  (order.status === "CONFIRMED" &&
                    order.approvalStatus === "PENDING"));
              const isHighlighted =
                Boolean(highlightOrderCode) &&
                order.orderCode.toUpperCase() === highlightOrderCode?.toUpperCase();
              return (
                <div
                  key={order.id}
                  id={`teacher-order-${order.orderCode}`}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                    isHighlighted
                      ? "border-amber-500 bg-amber-50/70 ring-2 ring-amber-400/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-blue-700">
                        {order.orderCode}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          hasStaffAttachment
                            ? "border-rose-300 bg-rose-50 text-rose-800"
                            : stMeta.badgeCls
                        }`}
                      >
                        {hasStaffAttachment
                          ? order.paymentConfirmed && (order.amountVnd ?? 0) > 0
                            ? "Đã TT — Cần chủ web xử lý thủ công"
                            : "Cần chủ web xử lý thủ công"
                          : stMeta.label}
                      </span>
                      {order.approvalStatus === "PENDING" &&
                        order.status !== "CANCELLED" && (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            {order.paymentConfirmed && (order.amountVnd ?? 0) > 0
                              ? "Đã TT — Chờ duyệt mở lớp"
                              : "Chờ duyệt vào lớp"}
                          </span>
                        )}
                      {order.approvalStatus === "REJECTED" && (
                        <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          {order.paymentConfirmed && (order.amountVnd ?? 0) > 0
                            ? "Từ chối mở lớp — Giữ đơn hoàn/đổi"
                            : "Đã từ chối"}
                        </span>
                      )}
                      <span className="font-semibold text-slate-800">
                        {formatMaterialPriceVnd(order.amountVnd)}
                      </span>
                      {order.extraClassCode && (
                        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                          Combo {(order.primaryClassCode || cls.code)}+{order.extraClassCode}
                        </span>
                      )}
                      {order.paymentConfirmed &&
                        (order.amountVnd ?? 0) > 0 &&
                        order.status !== "CANCELLED" &&
                        order.approvalStatus !== "REJECTED" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Đã báo CK
                        </span>
                      )}
                      {order.hasBill && order.billUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewBill({
                              orderCode: order.orderCode,
                              buyerName: masked
                                ? maskDisplayName(order.buyerName)
                                : order.buyerName,
                              billUrl: order.billUrl!,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800 hover:bg-indigo-100"
                        >
                          <Receipt className="h-3 w-3" />
                          <span>Xem ảnh bill</span>
                        </button>
                      )}
                      {order.sourceLabel &&
                        order.status !== "CANCELLED" &&
                        order.approvalStatus !== "REJECTED" && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            order.sourceKind === "PAYMENT"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : order.sourceKind === "GOOGLE_FORM"
                              ? "border-blue-200 bg-blue-50 text-blue-800"
                              : order.sourceKind === "ADMIN"
                              ? "border-violet-200 bg-violet-50 text-violet-800"
                              : "border-amber-200 bg-amber-50 text-amber-900"
                          }`}
                        >
                          {order.sourceLabel}
                        </span>
                      )}
                      {isApprovedOrEnrolled && !hasStaffAttachment && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                            <UserCheck className="h-3 w-3" />
                            Đã vào lớp
                          </span>
                        )}
                      {hasStaffAttachment && (
                        <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800 leading-snug">
                          {"Gắn TK GV/Admin — Chưa tạo ghi danh SV "}
                        </span>
                      )}
                    </div>
                    <BuyerContactBadges
                      buyerName={order.buyerName}
                      buyerContact={order.buyerContact}
                      studentCode={order.studentCode}
                      compact
                      maskPii={masked}
                    />
                    {order.note && (
                      <div className="text-[11px] text-slate-500">
                        Ghi chú: {masked ? maskPiiInText(order.note) : order.note}
                      </div>
                    )}
                    {order.rejectionReason && (
                      <div className="text-[11px] font-medium text-rose-700">
                        Lý do từ chối:{" "}
                        {masked
                          ? maskPiiInText(order.rejectionReason)
                          : order.rejectionReason}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      {new Date(order.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {canApproveOrder && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUpdateOrderAction(order, "approve_and_enroll")
                          }
                          title="Xác nhận (nếu cần), duyệt tài khoản/yêu cầu và mở lớp cho sinh viên"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <UserCheck className="h-3 w-3" />
                          <span>Duyệt &amp; Mở lớp</span>
                        </button>
                      )}
                      {order.approvalStatus === "PENDING" &&
                        order.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateOrderAction(order, "reject_approval")
                            }
                            title="Từ chối mở lớp (đơn đã thanh toán vẫn được giữ nguyên lịch sử để Admin xử lý hoàn/đổi)"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>Từ chối mở lớp</span>
                          </button>
                        )}
                      {order.status === "CONFIRMED" &&
                        order.approvalStatus !== "PENDING" &&
                        order.approvalStatus !== "REJECTED" &&
                        order.enrolledAt &&
                        !order.studentCode &&
                        !order.attachedStaffAccount && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateOrderAction(order, "approve_and_enroll")
                            }
                            title="Đơn đã xác nhận thanh toán nhưng chưa có tài khoản: hệ thống tự tạo tài khoản từ SĐT/Gmail của khách, mở lớp và gửi mật khẩu tạm qua Gmail"
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            <UserCheck className="h-3 w-3" />
                            <span>Cấp tài khoản cho khách</span>
                          </button>
                        )}
                      {order.status === "PENDING" && canApproveOrder && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUpdateOrderAction(order, "confirm")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          <span>Chỉ xác nhận</span>
                        </button>
                      )}
                      {order.status === "PENDING" && !order.paymentConfirmed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUpdateOrderAction(order, "cancel")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <XCircle className="h-3 w-3" />
                          <span>Hủy</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <BillPreviewModal
        target={previewBill}
        onClose={() => setPreviewBill(null)}
      />
    </section>
  );
}
