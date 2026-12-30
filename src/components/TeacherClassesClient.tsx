"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExamStatus, RevealMode, UserStatus } from "@prisma/client";
import { useScrollLock } from "@/lib/scroll-lock";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import {
  AnimatePresence,
  motion,
  useAnimationControls,
} from "framer-motion";
import {
  AlertCircle,
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  formatClassDisplayName,
  formatMaterialPriceVnd,
  formatStudentOrAccountCodeLabel,
  MATERIAL_ORDER_STATUS_META,
  parseBuyerContact,
} from "@/lib/class-materials";
import {
  maskDisplayName,
  maskEmail,
  maskPhone,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import {
  PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS,
  STANDARD_STUDENT_DAILY_MAX_ATTEMPTS,
} from "@/lib/daily-attempts";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";
import { BillPreviewModal, type BillPreviewTarget } from "./BillPreviewModal";
import { InlineStudentOrderCell } from "./InlineStudentOrderCell";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { RouteActionLink } from "./RouteActionLink";
import {
  TeacherClassMaterialsSection,
  type TeacherClassMaterialItem,
  type TeacherClassMaterialOrderItem,
} from "./TeacherClassMaterialsSection";
import { useToast } from "./ToastProvider";
import { withDisplayOrders } from "@/lib/student-order";

export interface AvailableStudentOption {
  id: string;
  fullName: string;
  username: string;
  status: UserStatus;
}

export interface ClassStudentSummary extends AvailableStudentOption {
  studentOrder: number | null;
}

export interface ClassDepartureItem {
  id: string;
  studentId: string;
  fullName: string;
  username: string;
  attemptsCount: number;
  leftAt: string;
}

export interface ClassAssignedExam {
  id: string;
  title: string;
  subject: string;
  coverImageUrl?: string;
  shareCode: string;
  status: ExamStatus;
  revealMode: RevealMode;
  displayMode: "ONE_BY_ONE" | "ALL_IN_ONE";
  durationMinutes: number;
  maxAttempts: number;
  openAt: string | null;
  closeAt: string | null;
  createdAt: string;
  questionCount: number;
  attemptCount: number;
  testAttemptCount?: number;
  creator: { id: string; fullName: string; username: string };
  canOpen: boolean;
  canEdit: boolean;
}

export interface AvailableExamOption {
  id: string;
  title: string;
  shareCode: string;
  status: ExamStatus;
  durationMinutes: number;
  questionCount: number;
}

export interface CourseClassItem {
  id: string;
  code: string;
  name: string;
  teacherId: string | null;
  maxCapacity: number;
  isOpen: boolean;
  materialPurchaseEnabled?: boolean;
  materialPrice?: number | null;
  materialPaymentNote?: string | null;
  teacher: { id: string; fullName: string; username: string } | null;
  examCount: number;
  activeStudentCount?: number;
  exams: ClassAssignedExam[];
  students: ClassStudentSummary[];
  materials?: TeacherClassMaterialItem[];
  materialOrders?: TeacherClassMaterialOrderItem[];
  departures?: ClassDepartureItem[];
}

const EXAM_STATUS_META: Record<ExamStatus, { label: string; cls: string }> = {
  PUBLISHED: {
    label: "Đang mở",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  DRAFT: {
    label: "Bản nháp",
    cls: "border-amber-200 bg-amber-50 text-amber-800",
  },
  CLOSED: {
    label: "Đã đóng",
    cls: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

function formatClassAssignedExamsHeading(
  exams: Array<{ subject?: string | null }>
): string {
  const seen = new Set<string>();
  const subjects: string[] = [];
  for (const ex of exams) {
    const cleaned = (ex.subject || "")
      .trim()
      .replace(/^môn\s+/i, "")
      .trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      subjects.push(cleaned);
    }
  }
  if (subjects.length === 1) {
    return `Bài tập môn ${subjects[0]}`;
  }
  if (subjects.length === 2) {
    return `Bài tập môn ${subjects.join(" / ")}`;
  }
  return "Bài tập / đề kiểm tra";
}

function formatDateTimeVi(iso: string | null): string {
  if (!iso) return "Không giới hạn";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

type ClassFieldKey = "code" | "name" | "maxCapacity";
type ClassFormErrors = Partial<Record<ClassFieldKey, string>>;

const STUDENT_STATUS_BADGE: Record<UserStatus, { label: string; cls: string }> = {
  ACTIVE: {
    label: "Đã duyệt",
    cls: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  PENDING: {
    label: "Chờ duyệt",
    cls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  LOCKED: {
    label: "Đã khóa",
    cls: "border-red-300 bg-red-50 text-red-800",
  },
  REJECTED: {
    label: "Đã từ chối",
    cls: "border-rose-300 bg-rose-50 text-rose-800",
  },
};

function normalizeCodeForCompare(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

/**
 * Shared client-side validation for both Create and Edit class forms.
 * Keeps field-level messages and rules identical across both flows.
 */
function validateClassFormFields(
  input: { code: string; name: string; maxCapacityRaw: string },
  existingClasses: CourseClassItem[],
  options?: { excludeClassId?: string; minCapacity?: number }
): ClassFormErrors {
  const errors: ClassFormErrors = {};
  const trimmedCode = input.code.trim();
  const normalizedCode = normalizeCodeForCompare(input.code);

  if (!trimmedCode) {
    errors.code = "Vui lòng nhập mã lớp";
  } else if (
    existingClasses.some(
      (c) =>
        c.id !== options?.excludeClassId &&
        normalizeCodeForCompare(c.code) === normalizedCode
    )
  ) {
    errors.code = "Mã lớp này đã tồn tại";
  } else if (
    normalizedCode.length < 2 ||
    normalizedCode.length > 30 ||
    !/^[A-Za-z0-9_-]+$/.test(normalizedCode)
  ) {
    errors.code =
      "Mã lớp gồm 2–30 ký tự (chữ không dấu, số, - hoặc _)";
  }

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    errors.name = "Vui lòng nhập tên lớp học phần";
  } else if (trimmedName.length < 2 || trimmedName.length > 120) {
    errors.name = "Tên lớp học phần phải từ 2 đến 120 ký tự";
  }

  const trimmedCap = input.maxCapacityRaw.trim();
  if (!trimmedCap) {
    errors.maxCapacity = "Vui lòng nhập sĩ số tối đa";
  } else if (!/^\d+$/.test(trimmedCap)) {
    errors.maxCapacity = "Sĩ số tối đa phải là số nguyên lớn hơn 0";
  } else {
    const parsedCap = Number(trimmedCap);
    if (!Number.isInteger(parsedCap) || parsedCap < 1) {
      errors.maxCapacity = "Sĩ số tối đa phải là số nguyên lớn hơn 0";
      } else if (parsedCap > 1000) {
      errors.maxCapacity = "Sĩ số tối đa tối đa là 1000";
    } else if (
      options?.minCapacity !== undefined &&
      parsedCap < options.minCapacity
    ) {
      errors.maxCapacity = `Sĩ số tối đa không được nhỏ hơn số sinh viên hiện tại (${options.minCapacity})`;
    }
  }

  return errors;
}

function SlideErrorText({ message }: { message?: string }) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.p
          role="alert"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="mt-1 text-xs font-medium text-red-600"
        >
          {message}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

function StudentApprovalTogglePill({
  student,
  canEdit,
  busy,
  pulsing,
  testId,
  onToggle,
}: {
  student: ClassStudentSummary;
  canEdit: boolean;
  busy: boolean;
  pulsing: boolean;
  testId?: string;
  onToggle: () => void;
}) {
  const stBadge = STUDENT_STATUS_BADGE[student.status];
  const isApproved = student.status === "ACTIVE";
  const isPending = student.status === "PENDING";
  const isLocked = student.status === "LOCKED";

  return (
    <motion.button
      type="button"
      data-testid={testId}
      disabled={busy || !canEdit}
      onClick={onToggle}
      whileHover={busy ? undefined : { scale: 1.04 }}
      whileTap={busy ? undefined : { scale: 0.92 }}
      animate={pulsing ? { scale: [1, 1.09, 1] } : { scale: 1 }}
      transition={{ duration: 0.24, ease: "easeOut" }}
      title={
        isPending
          ? "Nhấn 1 lần để duyệt thành Đã duyệt"
          : isApproved
          ? "Nhấn 1 lần để chuyển về Chờ duyệt"
          : "Tài khoản đang khóa — nhấn để mở khóa thành Đã duyệt"
      }
      aria-label={`${student.fullName} — ${stBadge.label}. Nhấn để đổi trạng thái`}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-semibold transition-colors duration-200 cursor-pointer disabled:cursor-wait disabled:opacity-70 ${
        stBadge.cls
      } ${
        isPending
          ? "hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800"
          : isApproved
          ? "hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800"
          : "hover:border-emerald-400"
      }`}
    >
      {!isLocked && (
        <span
          aria-hidden="true"
          className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
            isApproved
              ? "justify-end bg-emerald-500"
              : "justify-start bg-amber-400"
          }`}
        >
          <motion.span
            layout
            transition={{
              type: "spring",
              stiffness: 520,
              damping: 30,
            }}
            className="h-3 w-3 rounded-full bg-white shadow-xs"
          />
        </span>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={busy ? "loading" : student.status}
          initial={{ opacity: 0, y: 4, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.9 }}
          transition={{ duration: 0.16, ease: UX_EASE }}
          className="inline-flex items-center gap-1"
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : isApproved ? (
            <Check className="h-3 w-3 stroke-[2.5]" />
          ) : isPending ? (
            <Clock className="h-3 w-3" />
          ) : (
            <Lock className="h-3 w-3" />
          )}
          <span>{busy ? "Đang lưu..." : stBadge.label}</span>
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export function TeacherClassesClient(props: {
  initialClasses: CourseClassItem[];
  allStudents: AvailableStudentOption[];
  availableExams: AvailableExamOption[];
  currentUserId: string;
  isAdmin: boolean;
  initialClassId?: string | null;
  initialSectionMode?: "all" | "students" | "exams" | "materials";
  initialOrderCode?: string | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask();

  const [classes, setClasses] = useState<CourseClassItem[]>(props.initialClasses);
  const [allStudentsList, setAllStudentsList] = useState<AvailableStudentOption[]>(
    props.allStudents
  );
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [orderFeedFilter, setOrderFeedFilter] = useState<"all" | "pending" | "bill">(
    "all"
  );
  const [classSearch, setClassSearch] = useState("");
  const [classStatusFilter, setClassStatusFilter] = useState<
    "ALL" | "OPEN" | "CLOSED"
  >("ALL");
  const [classFocusFilter, setClassFocusFilter] = useState<
    "ALL" | "NEEDS_ATTENTION" | "HAS_EXAMS" | "NO_EXAMS" | "FULL" | "MINE"
  >("ALL");
  const [classSortBy, setClassSortBy] = useState<
    "CODE_ASC" | "STUDENTS_DESC" | "EXAMS_DESC" | "PENDING_DESC"
  >("CODE_ASC");
  const [previewBill, setPreviewBill] = useState<BillPreviewTarget | null>(null);
  const [busyTopOrderId, setBusyTopOrderId] = useState<string | null>(null);
  const [confirmRejectOrder, setConfirmRejectOrder] = useState<{
    cls: CourseClassItem;
    order: TeacherClassMaterialOrderItem;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectModalErr, setRejectModalErr] = useState("");
  const [recentlyRejectedIds, setRecentlyRejectedIds] = useState<string[]>([]);

  const initialTargetClass = props.initialClassId
    ? props.initialClasses.find(
        (c) =>
          c.id === props.initialClassId &&
          (props.isAdmin || c.teacherId === props.currentUserId)
      ) ?? null
    : null;

  // Hiệu ứng highlight hàng vừa tạo mới trong 1 giây
  const [recentlyCreatedId, setRecentlyCreatedId] = useState<string | null>(null);
  const [hasMountedRows, setHasMountedRows] = useState(false);
  const highlightTimerRef = useRef<number | null>(null);
  const statusPulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setHasMountedRows(true));
    return () => {
      window.cancelAnimationFrame(id);
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (statusPulseTimerRef.current) {
        window.clearTimeout(statusPulseTimerRef.current);
      }
    };
  }, []);

  // Form tạo lớp mới
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newMaxCapacity, setNewMaxCapacity] = useState("1000");
  const [newIsOpen, setNewIsOpen] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createErrors, setCreateErrors] = useState<ClassFormErrors>({});

  const createCodeCtrl = useAnimationControls();
  const createNameCtrl = useAnimationControls();
  const createCapCtrl = useAnimationControls();

  // Chỉnh sửa toàn bộ thông tin lớp (modal)
  const [editingClass, setEditingClass] = useState<CourseClassItem | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [editMaxCapacity, setEditMaxCapacity] = useState("1000");
  const [editIsOpen, setEditIsOpen] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErrors, setEditErrors] = useState<ClassFormErrors>({});

  const editCodeCtrl = useAnimationControls();
  const editNameCtrl = useAnimationControls();
  const editCapCtrl = useAnimationControls();

  // Xóa lớp (hộp thoại xác nhận)
  const [confirmDeleteClass, setConfirmDeleteClass] =
    useState<CourseClassItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const editClassModalRef = useRef<HTMLFormElement | null>(null);
  const deleteClassModalRef = useRef<HTMLDivElement | null>(null);
  const rejectOrderModalRef = useRef<HTMLDivElement | null>(null);
  const manageClassModalRef = useRef<HTMLDivElement | null>(null);

  // Quản lý sinh viên & bài giao trong lớp (mở bằng modal theo classId)
  const [managingClassId, setManagingClassId] = useState<string | null>(
    initialTargetClass?.id ?? null
  );
  useScrollLock(Boolean(managingClassId), {
    containerRef: manageClassModalRef,
    onEscape: () => setManagingClassId(null),
  });
  useScrollLock(Boolean(editingClass), {
    containerRef: editClassModalRef,
    onEscape: () => {
      if (!savingEdit) setEditingClass(null);
    },
  });
  useScrollLock(Boolean(confirmDeleteClass), {
    containerRef: deleteClassModalRef,
    onEscape: () => {
      if (!deletingId) setConfirmDeleteClass(null);
    },
  });
  useScrollLock(Boolean(confirmRejectOrder), {
    containerRef: rejectOrderModalRef,
    onEscape: () => {
      if (!busyTopOrderId) setConfirmRejectOrder(null);
    },
  });
  const [modalSectionMode, setModalSectionMode] = useState<
    "all" | "students" | "exams" | "materials"
  >(initialTargetClass ? props.initialSectionMode || "materials" : "all");
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentIdToAdd, setSelectedStudentIdToAdd] = useState("");
  const [addStudentOrder, setAddStudentOrder] = useState("");
  const [examSearch, setExamSearch] = useState("");
  const [selectedExamIdToAdd, setSelectedExamIdToAdd] = useState("");
  const [expandedExamId, setExpandedExamId] = useState<string | null>(
    initialTargetClass?.exams[0]?.id ?? null
  );
  const [confirmRemoveExam, setConfirmRemoveExam] =
    useState<ClassAssignedExam | null>(null);
  const [confirmPublishExam, setConfirmPublishExam] =
    useState<ClassAssignedExam | null>(null);
  const [batchApprovingPending, setBatchApprovingPending] = useState(false);
  const [transferTargets, setTransferTargets] = useState<Record<string, string>>({});
  const [confirmTransfer, setConfirmTransfer] = useState<{
    student: ClassStudentSummary;
    targetClassId: string;
    targetClassCode: string;
  } | null>(null);
  const [confirmRemoveStudent, setConfirmRemoveStudent] =
    useState<ClassStudentSummary | null>(null);
  const [busyStudentAction, setBusyStudentAction] = useState<string | null>(null);
  const [busyStatusMap, setBusyStatusMap] = useState<Record<string, boolean>>({});
  const [lastToggledStatusId, setLastToggledStatusId] = useState<string | null>(
    null
  );
  const [modalErr, setModalErr] = useState("");

  const managingClass =
    classes.find((c) => c.id === managingClassId) || null;

  function triggerFieldShake(
    errors: ClassFormErrors,
    controls: {
      code: ReturnType<typeof useAnimationControls>;
      name: ReturnType<typeof useAnimationControls>;
      maxCapacity: ReturnType<typeof useAnimationControls>;
    }
  ) {
    const shakeAnim = {
      x: [0, -8, 8, -5, 5, -2, 0],
      transition: { duration: 0.3, ease: UX_EASE },
    };
    if (errors.code) void controls.code.start(shakeAnim);
    if (errors.name) void controls.name.start(shakeAnim);
    if (errors.maxCapacity) void controls.maxCapacity.start(shakeAnim);
  }

  function canManage(cls: CourseClassItem) {
    return props.isAdmin || cls.teacherId === props.currentUserId;
  }

  async function handleTopFeedApprove(
    cls: CourseClassItem,
    order: TeacherClassMaterialOrderItem
  ) {
    if (!canManage(cls) || busyTopOrderId) return;
    setBanner(null);
    setBusyTopOrderId(order.id);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}/material-orders`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action: "approve_and_enroll" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể duyệt đơn hàng này.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      setClasses((prev) =>
        prev.map((item) => ({
          ...item,
          materialOrders: (item.materialOrders ?? []).map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  ...data.order,
                  isExtraClassCopy: o.isExtraClassCopy,
                }
              : o
          ),
        }))
      );
      showToast(data.message || "Đã duyệt đơn thành công!", "ok");
      dispatchNotificationSummary(data?.bellSummary);
      router.refresh();
    } catch {
      showToast("Lỗi kết nối máy chủ.", "err");
    } finally {
      setBusyTopOrderId(null);
    }
  }

  function openRejectOrderModal(
    cls: CourseClassItem,
    order: TeacherClassMaterialOrderItem
  ) {
    if (!canManage(cls) || busyTopOrderId) return;
    setRejectReason("");
    setRejectModalErr("");
    setConfirmRejectOrder({ cls, order });
  }

  async function handleConfirmTopFeedReject() {
    if (
      !confirmRejectOrder ||
      !canManage(confirmRejectOrder.cls) ||
      busyTopOrderId
    ) {
      return;
    }
    const { cls, order } = confirmRejectOrder;
    setBanner(null);
    setRejectModalErr("");
    setBusyTopOrderId(order.id);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}/material-orders`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          action: "reject_approval",
          reason: rejectReason.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể từ chối yêu cầu này.";
        setRejectModalErr(msg);
        showToast(msg, "err");
        return;
      }
      setClasses((prev) =>
        prev.map((item) => ({
          ...item,
          materialOrders: (item.materialOrders ?? []).map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  ...data.order,
                  isExtraClassCopy: o.isExtraClassCopy,
                }
              : o
          ),
        }))
      );
      setRecentlyRejectedIds((prev) =>
        prev.includes(order.id) ? prev : [...prev, order.id]
      );
      setConfirmRejectOrder(null);
      setRejectReason("");
      setRejectModalErr("");
      showToast(data.message || "Đã từ chối yêu cầu vào lớp.", "ok");
      dispatchNotificationSummary(data?.bellSummary);
    } catch {
      const msg = "Lỗi kết nối máy chủ.";
      setRejectModalErr(msg);
      showToast(msg, "err");
    } finally {
      setBusyTopOrderId(null);
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setBanner(null);

    const validationErrors = validateClassFormFields(
      { code: newCode, name: newName, maxCapacityRaw: newMaxCapacity },
      classes
    );

    if (Object.keys(validationErrors).length > 0) {
      setCreateErrors(validationErrors);
      triggerFieldShake(validationErrors, {
        code: createCodeCtrl,
        name: createNameCtrl,
        maxCapacity: createCapCtrl,
      });
      return;
    }

    setCreateErrors({});
    setCreating(true);
    try {
      const res = await fetch("/api/teacher/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newCode,
          name: newName,
          maxCapacity: Number(newMaxCapacity.trim()),
          isOpen: newIsOpen,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const field = data.field as ClassFieldKey | undefined;
        if (field && ["code", "name", "maxCapacity"].includes(field)) {
          const nextErr: ClassFormErrors = { [field]: data.error };
          setCreateErrors(nextErr);
          triggerFieldShake(nextErr, {
            code: createCodeCtrl,
            name: createNameCtrl,
            maxCapacity: createCapCtrl,
          });
        } else {
          const errText = data.error || "Không thể tạo lớp học phần.";
          setBanner({ type: "err", text: errText });
          showToast(errText, "err");
        }
        return;
      }

      const created: CourseClassItem = {
        id: data.class.id,
        code: data.class.code,
        name: data.class.name,
        teacherId: data.class.teacherId,
        maxCapacity: data.class.maxCapacity,
        isOpen: data.class.isOpen,
        materialPurchaseEnabled: data.class.materialPurchaseEnabled ?? true,
        materialPrice: data.class.materialPrice ?? null,
        materialPaymentNote: data.class.materialPaymentNote ?? null,
        teacher: data.class.teacher,
        examCount: data.class._count?.examAssignments ?? 0,
        exams: [],
        students: [],
        materials: [],
        materialOrders: [],
      };
      setClasses((prev) =>
        [...prev, created].sort((a, b) => a.code.localeCompare(b.code))
      );

      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      setRecentlyCreatedId(created.id);
      highlightTimerRef.current = window.setTimeout(() => {
        setRecentlyCreatedId(null);
      }, 1000);

      setNewCode("");
      setNewName("");
      setNewMaxCapacity("1000");
      setNewIsOpen(true);
      setCreateErrors({});
      const okMsg =
        data.message || `Đã tạo lớp học phần ${created.code} thành công!`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(cls: CourseClassItem) {
    setEditingClass(cls);
    setEditCode(cls.code);
    setEditName(cls.name);
    setEditMaxCapacity(String(cls.maxCapacity));
    setEditIsOpen(cls.isOpen);
    setEditErrors({});
    setBanner(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClass || savingEdit) return;
    setBanner(null);

    const validationErrors = validateClassFormFields(
      { code: editCode, name: editName, maxCapacityRaw: editMaxCapacity },
      classes,
      {
        excludeClassId: editingClass.id,
        minCapacity: editingClass.students.length,
      }
    );

    if (Object.keys(validationErrors).length > 0) {
      setEditErrors(validationErrors);
      triggerFieldShake(validationErrors, {
        code: editCodeCtrl,
        name: editNameCtrl,
        maxCapacity: editCapCtrl,
      });
      return;
    }

    setEditErrors({});
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/teacher/classes/${editingClass.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizeCodeForCompare(editCode),
          name: editName.trim(),
          maxCapacity: Number(editMaxCapacity.trim()),
          isOpen: editIsOpen,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const field = data.field as ClassFieldKey | undefined;
        if (field && ["code", "name", "maxCapacity"].includes(field)) {
          const nextErr: ClassFormErrors = { [field]: data.error };
          setEditErrors(nextErr);
          triggerFieldShake(nextErr, {
            code: editCodeCtrl,
            name: editNameCtrl,
            maxCapacity: editCapCtrl,
          });
        } else {
          const errText = data.error || "Không thể cập nhật lớp học phần.";
          setBanner({ type: "err", text: errText });
          showToast(errText, "err");
        }
        return;
      }

      const updated: CourseClassItem = {
        id: data.class.id,
        code: data.class.code,
        name: data.class.name,
        teacherId: data.class.teacherId,
        maxCapacity: data.class.maxCapacity,
        isOpen: data.class.isOpen,
        materialPurchaseEnabled:
          data.class.materialPurchaseEnabled ??
          editingClass.materialPurchaseEnabled ??
          true,
        materialPrice:
          data.class.materialPrice !== undefined
            ? data.class.materialPrice
            : editingClass.materialPrice ?? null,
        materialPaymentNote:
          data.class.materialPaymentNote !== undefined
            ? data.class.materialPaymentNote
            : editingClass.materialPaymentNote ?? null,
        teacher: data.class.teacher,
        examCount: editingClass.examCount,
        exams: editingClass.exams,
        students: data.class.students ?? editingClass.students,
        materials: editingClass.materials ?? [],
        materialOrders: editingClass.materialOrders ?? [],
        departures: editingClass.departures,
      };
      setClasses((prev) =>
        prev
          .map((item) => (item.id === updated.id ? updated : item))
          .sort((a, b) => a.code.localeCompare(b.code))
      );
      setEditingClass(null);
      setBanner({
        type: "ok",
        text: `Đã cập nhật lớp học phần ${updated.code}.`,
      });
      showToast("Đã cập nhật lớp học phần", "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setSavingEdit(false);
    }
  }

  function handleRequestDelete(cls: CourseClassItem) {
    setBanner(null);
    if (cls.students.length > 0) {
      const errText = `Lớp ${cls.code} hiện còn ${cls.students.length} sinh viên. Vui lòng chuyển hết sinh viên sang lớp khác trước khi xóa lớp.`;
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
      return;
    }
    setConfirmDeleteClass(cls);
  }

  async function handleConfirmDelete(cls: CourseClassItem) {
    if (deletingId) return;
    setBanner(null);
    setDeletingId(cls.id);
    try {
      const res = await fetch(`/api/teacher/classes/${cls.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể xóa lớp học phần.";
        setBanner({ type: "err", text: errText });
        showToast(errText, "err");
        return;
      }
      setClasses((prev) => prev.filter((item) => item.id !== cls.id));
      setConfirmDeleteClass(null);
      const okMsg = data.message || `Đã xóa lớp học phần ${cls.code}.`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
    } catch {
      const errText = "Lỗi kết nối máy chủ.";
      setBanner({ type: "err", text: errText });
      showToast(errText, "err");
    } finally {
      setDeletingId(null);
    }
  }

  function openClassWorkspace(
    cls: CourseClassItem,
    mode: "all" | "students" | "exams" | "materials" = "all"
  ) {
    setManagingClassId(cls.id);
    setModalSectionMode(mode);
    setStudentSearch("");
    setSelectedStudentIdToAdd("");
    setAddStudentOrder("");
    setExamSearch("");
    setSelectedExamIdToAdd("");
    setExpandedExamId(cls.exams[0]?.id ?? null);
    setConfirmRemoveExam(null);
    setConfirmRemoveStudent(null);
    setConfirmTransfer(null);
    setModalErr("");
  }

  function openStudentManager(cls: CourseClassItem) {
    openClassWorkspace(cls, "students");
  }

  function openExamManager(cls: CourseClassItem) {
    openClassWorkspace(cls, "exams");
  }

  async function handleAddStudent() {
    if (!managingClass || !selectedStudentIdToAdd || busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction("add");
    try {
      const orderValue = addStudentOrder.trim()
        ? Number(addStudentOrder.trim())
        : null;
      const res = await fetch(
        `/api/teacher/classes/${managingClass.id}/students`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "add",
            studentId: selectedStudentIdToAdd,
            studentOrder: orderValue,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setModalErr(data.error || "Không thể thêm sinh viên vào lớp.");
        return;
      }

      const addedStudent = data.student as ClassStudentSummary;
      setClasses((prev) =>
        prev.map((cls) =>
          cls.id === managingClass.id
            ? {
                ...cls,
                students: [...cls.students, addedStudent],
              }
            : cls
        )
      );
      setSelectedStudentIdToAdd("");
      setAddStudentOrder("");
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
      dispatchNotificationSummary(data?.bellSummary);
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handleRemoveStudent(student: ClassStudentSummary) {
    if (!managingClass || busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction(`remove:${student.id}`);
    try {
      const res = await fetch(
        `/api/teacher/classes/${managingClass.id}/students`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studentId: student.id }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setModalErr(data.error || "Không thể xóa sinh viên khỏi lớp.");
        return;
      }

      setClasses((prev) =>
        prev.map((cls) =>
          cls.id === managingClass.id
            ? {
                ...cls,
                students: cls.students.filter((st) => st.id !== student.id),
                departures: data.departure
                  ? [data.departure, ...(cls.departures || [])].slice(0, 15)
                  : cls.departures,
              }
            : cls
        )
      );
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handleTransferStudent(student: ClassStudentSummary) {
    if (!managingClass || busyStudentAction) return;
    const targetClassId = transferTargets[student.id];
    if (!targetClassId) {
      setModalErr(`Vui lòng chọn lớp đích để chuyển cho ${student.fullName}.`);
      return;
    }

    setModalErr("");
    setBusyStudentAction(`transfer:${student.id}`);
    try {
      const res = await fetch(
        `/api/teacher/classes/${managingClass.id}/students`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "transfer",
            studentId: student.id,
            targetClassId,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setModalErr(data.error || "Không thể chuyển lớp cho sinh viên.");
        return;
      }

      setClasses((prev) =>
        prev.map((cls) => {
          if (cls.id === managingClass.id) {
            return {
              ...cls,
              students: cls.students.filter((st) => st.id !== student.id),
            };
          }
          if (cls.id === targetClassId) {
            const exists = cls.students.some((st) => st.id === student.id);
            return {
              ...cls,
              students: exists
                ? cls.students
                : [
                    ...cls.students,
                    {
                      ...student,
                      studentOrder: data.student?.studentOrder ?? null,
                    },
                  ],
            };
          }
          return cls;
        })
      );
      setTransferTargets((prev) => {
        const next = { ...prev };
        delete next[student.id];
        return next;
      });
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handleToggleStudentApproval(student: ClassStudentSummary) {
    if (!managingClass || !canManage(managingClass)) return;
    if (busyStatusMap[student.id]) return;

    const nextStatus: "ACTIVE" | "PENDING" =
      student.status === "ACTIVE" ? "PENDING" : "ACTIVE";

    setModalErr("");
    setBusyStatusMap((prev) => ({ ...prev, [student.id]: true }));
    try {
      const res = await fetch(`/api/teacher/students/${student.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText =
          data.error || "Không thể cập nhật trạng thái duyệt sinh viên.";
        setModalErr(errText);
        showToast(errText, "err");
        return;
      }

      const updatedStatus = data.student.status as UserStatus;
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          students: cls.students.map((item) =>
            item.id === student.id ? { ...item, status: updatedStatus } : item
          ),
        }))
      );
      setAllStudentsList((prev) =>
        prev.map((item) =>
          item.id === student.id ? { ...item, status: updatedStatus } : item
        )
      );

      setLastToggledStatusId(student.id);
      if (statusPulseTimerRef.current) {
        window.clearTimeout(statusPulseTimerRef.current);
      }
      statusPulseTimerRef.current = window.setTimeout(() => {
        setLastToggledStatusId((prev) => (prev === student.id ? null : prev));
      }, 550);

      const okMsg =
        data.message ||
        (updatedStatus === "ACTIVE"
          ? `Đã duyệt sinh viên ${student.fullName}.`
          : `Đã chuyển ${student.fullName} về trạng thái chờ duyệt.`);
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      dispatchNotificationSummary(data?.bellSummary);
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStatusMap((prev) => {
        const next = { ...prev };
        delete next[student.id];
        return next;
      });
    }
  }

  async function handleBatchApprovePendingInClass(pendingIds: string[]) {
    if (!managingClass || pendingIds.length === 0 || batchApprovingPending) return;
    setModalErr("");
    setBatchApprovingPending(true);
    try {
      const res = await fetch("/api/teacher/students/batch-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "APPROVE", studentIds: pendingIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể duyệt hàng loạt.";
        setModalErr(errText);
        showToast(errText, "err");
        return;
      }
      const approvedSet = new Set(pendingIds);
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          students: cls.students.map((st) =>
            approvedSet.has(st.id) ? { ...st, status: "ACTIVE" } : st
          ),
        }))
      );
      setAllStudentsList((prev) =>
        prev.map((st) =>
          approvedSet.has(st.id) ? { ...st, status: "ACTIVE" } : st
        )
      );
      const okMsg =
        data.message || `Đã duyệt ${pendingIds.length} sinh viên xin vào lớp.`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      dispatchNotificationSummary(data?.bellSummary);
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBatchApprovingPending(false);
    }
  }

  async function handleAssignExamToClass() {
    if (!managingClass || !selectedExamIdToAdd || busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction("assign-exam");
    try {
      const res = await fetch(`/api/teacher/classes/${managingClass.id}/exams`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId: selectedExamIdToAdd }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể giao bài cho lớp.";
        setModalErr(errText);
        showToast(errText, "err");
        return;
      }
      const assigned = data.exam as ClassAssignedExam;
      setClasses((prev) =>
        prev.map((cls) => {
          if (cls.id !== managingClass.id) return cls;
          const nextExams = cls.exams.some((e) => e.id === assigned.id)
            ? cls.exams
            : [assigned, ...cls.exams];
          return {
            ...cls,
            exams: nextExams,
            examCount: nextExams.length,
          };
        })
      );
      setSelectedExamIdToAdd("");
      setExpandedExamId(assigned.id);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handlePublishClassExam(exam: ClassAssignedExam) {
    if (busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction(`publish-exam:${exam.id}`);
    try {
      const res = await fetch(`/api/teacher/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const errText =
          data?.error || "Không thể chuyển bài nháp thành bài làm.";
        setModalErr(errText);
        showToast(errText, "err");
        return;
      }
      setClasses((prev) =>
        prev.map((cls) => ({
          ...cls,
          exams: cls.exams.map((ex) =>
            ex.id === exam.id ? { ...ex, status: "PUBLISHED" } : ex
          ),
        }))
      );
      const okMsg = `Đã xuất bản "${exam.title}" thành bài làm cho sinh viên!`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      router.refresh();
    } catch {
      setModalErr("Lỗi kết nối máy chủ khi xuất bản bài.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  async function handleUnassignExamFromClass(exam: ClassAssignedExam) {
    if (!managingClass || busyStudentAction) return;
    setModalErr("");
    setBusyStudentAction(`unassign-exam:${exam.id}`);
    try {
      const res = await fetch(`/api/teacher/classes/${managingClass.id}/exams`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId: exam.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Không thể gỡ bài khỏi lớp.";
        setModalErr(errText);
        showToast(errText, "err");
        return;
      }
      setClasses((prev) =>
        prev.map((cls) => {
          if (cls.id !== managingClass.id) return cls;
          const nextExams = cls.exams.filter((e) => e.id !== exam.id);
          return {
            ...cls,
            exams: nextExams,
            examCount: nextExams.length,
          };
        })
      );
      if (expandedExamId === exam.id) setExpandedExamId(null);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
    } catch {
      setModalErr("Lỗi kết nối máy chủ.");
    } finally {
      setBusyStudentAction(null);
    }
  }

  const enrolledIdsInModal = new Set(
    managingClass?.students.map((st) => st.id) || []
  );
  const classCodesByStudentId = new Map<string, string[]>();
  for (const c of classes) {
    for (const s of c.students) {
      const list = classCodesByStudentId.get(s.id) || [];
      list.push(c.code);
      classCodesByStudentId.set(s.id, list);
    }
  }
  const modalSearchNorm = studentSearch.trim().toLowerCase();
  const candidateStudents = allStudentsList
    .filter((st) => {
      if (enrolledIdsInModal.has(st.id)) return false;
      if (st.status === "LOCKED") return false;
      return (
        !modalSearchNorm ||
        st.fullName.toLowerCase().includes(modalSearchNorm) ||
        st.username.toLowerCase().includes(modalSearchNorm)
      );
    })
    .sort((a, b) => {
      const aUnenrolled = (classCodesByStudentId.get(a.id)?.length || 0) === 0 ? 0 : 1;
      const bUnenrolled = (classCodesByStudentId.get(b.id)?.length || 0) === 0 ? 0 : 1;
      if (aUnenrolled !== bUnenrolled) return aUnenrolled - bUnenrolled;
      return a.username.localeCompare(b.username);
    });

  const filteredModalEnrolledStudents = managingClass
    ? withDisplayOrders(managingClass.students).filter(
        (st) =>
          !modalSearchNorm ||
          st.fullName.toLowerCase().includes(modalSearchNorm) ||
          st.username.toLowerCase().includes(modalSearchNorm)
      )
    : [];

  const targetClassesForModal = managingClass
    ? classes.filter((c) => c.id !== managingClass.id && canManage(c))
    : [];

  const pendingStudentsInModal = managingClass
    ? withDisplayOrders(managingClass.students).filter(
        (st) => st.status === "PENDING"
      )
    : [];

  const examSearchNorm = examSearch.trim().toLowerCase();
  const filteredModalExams = managingClass
    ? managingClass.exams.filter(
        (ex) =>
          !examSearchNorm ||
          ex.title.toLowerCase().includes(examSearchNorm) ||
          ex.shareCode.toLowerCase().includes(examSearchNorm)
      )
    : [];

  const assignedExamIdSet = new Set(managingClass?.exams.map((e) => e.id) || []);
  const assignableExamsForModal = props.availableExams.filter(
    (ex) => !assignedExamIdSet.has(ex.id)
  );

  // Không prefetch hàng loạt 30 route edit/results mỗi lần mở modal lớp (giảm tải lớn Vercel Function Invocations & CPU)

  // Gộp theo order.id để đơn combo 2 học phần chỉ hiện đúng 1 dòng & 1 nút Duyệt 1 chạm
  const manageableOrderMap = new Map<
    string,
    { cls: CourseClassItem; order: TeacherClassMaterialOrderItem }
  >();
  for (const cls of classes) {
    if (!canManage(cls)) continue;
    for (const order of cls.materialOrders ?? []) {
      // Loại bỏ hoàn toàn đơn miễn phí tự bấm qua web đã hủy/từ chối khỏi danh sách mới nhất
      // (riêng đơn vừa bấm Từ chối ngay trong phiên này giữ hiển thị nhãn Đã từ chối để giảng viên thấy kết quả)
      if (
        (order.amountVnd ?? 0) === 0 &&
        (order.status === "CANCELLED" || order.approvalStatus === "REJECTED") &&
        !recentlyRejectedIds.includes(order.id)
      ) {
        continue;
      }
      const existing = manageableOrderMap.get(order.id);
      if (
        !existing ||
        (existing.order.isExtraClassCopy && !order.isExtraClassCopy)
      ) {
        manageableOrderMap.set(order.id, { cls, order });
      }
    }
  }

  const isOrderApprovedOrEnrolled = (order: TeacherClassMaterialOrderItem) =>
    order.status === "CONFIRMED" &&
    order.approvalStatus !== "PENDING" &&
    order.approvalStatus !== "REJECTED" &&
    (order.approvalStatus === "APPROVED" ||
      Boolean(order.enrolledAt) ||
      Boolean(order.isStudentEnrolled));

  const isOrderPendingApproval = (order: TeacherClassMaterialOrderItem) => {
    if (order.status === "CANCELLED" || order.approvalStatus !== "PENDING") {
      return false;
    }
    if (order.orderType !== "EXTRA_ATTEMPTS" && order.isStudentEnrolled) {
      return false;
    }
    return order.status === "PENDING" || order.status === "CONFIRMED";
  };

  const allManageableOrders = Array.from(manageableOrderMap.values()).sort(
    (a, b) => {
      const aPending = isOrderPendingApproval(a.order);
      const bPending = isOrderPendingApproval(b.order);
      if (aPending && !bPending) return -1;
      if (!aPending && bPending) return 1;
      return (
        new Date(b.order.createdAt).getTime() -
        new Date(a.order.createdAt).getTime()
      );
    }
  );

  const pendingOrdersTotal = allManageableOrders.filter(({ order }) =>
    isOrderPendingApproval(order)
  ).length;
  const billOrdersTotal = allManageableOrders.filter(
    ({ order }) => Boolean(order.hasBill)
  ).length;

  const visibleTopOrders = allManageableOrders
    .filter(({ order }) => {
      if (orderFeedFilter === "pending") return isOrderPendingApproval(order);
      if (orderFeedFilter === "bill") return Boolean(order.hasBill);
      return true;
    })
    .slice(0, 50);

  function getClassActiveCount(cls: CourseClassItem) {
    const editable = canManage(cls);
    return editable
      ? cls.students.filter((s) => s.status === "ACTIVE").length
      : cls.activeStudentCount ??
          cls.students.filter((s) => s.status === "ACTIVE").length;
  }

  function resetClassFilters() {
    setClassSearch("");
    setClassStatusFilter("ALL");
    setClassFocusFilter("ALL");
    setClassSortBy("CODE_ASC");
  }

  const classSearchNorm = classSearch.trim().toLowerCase();
  const filteredClasses = classes
    .filter((cls) => {
      if (classSearchNorm) {
        const matchCode = cls.code.toLowerCase().includes(classSearchNorm);
        const matchName = cls.name.toLowerCase().includes(classSearchNorm);
        const matchTeacherName = (cls.teacher?.fullName ?? "")
          .toLowerCase()
          .includes(classSearchNorm);
        const matchTeacherUser = (cls.teacher?.username ?? "")
          .toLowerCase()
          .includes(classSearchNorm);
        if (
          !matchCode &&
          !matchName &&
          !matchTeacherName &&
          !matchTeacherUser
        ) {
          return false;
        }
      }
      if (classStatusFilter === "OPEN" && !cls.isOpen) return false;
      if (classStatusFilter === "CLOSED" && cls.isOpen) return false;

      if (classFocusFilter !== "ALL") {
        const activeCount = getClassActiveCount(cls);
        const pendingCount = cls.students.filter(
          (s) => s.status === "PENDING"
        ).length;
        const pendingOrdersCount = (cls.materialOrders ?? []).filter(
          isOrderPendingApproval
        ).length;
        if (
          classFocusFilter === "NEEDS_ATTENTION" &&
          pendingCount === 0 &&
          pendingOrdersCount === 0
        ) {
          return false;
        }
        if (classFocusFilter === "HAS_EXAMS" && cls.examCount === 0) {
          return false;
        }
        if (classFocusFilter === "NO_EXAMS" && cls.examCount > 0) {
          return false;
        }
        if (classFocusFilter === "FULL" && activeCount < cls.maxCapacity) {
          return false;
        }
        if (
          classFocusFilter === "MINE" &&
          cls.teacherId !== props.currentUserId
        ) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (classSortBy === "STUDENTS_DESC") {
        const diff = getClassActiveCount(b) - getClassActiveCount(a);
        return diff !== 0 ? diff : a.code.localeCompare(b.code);
      }
      if (classSortBy === "EXAMS_DESC") {
        const diff = b.examCount - a.examCount;
        return diff !== 0 ? diff : a.code.localeCompare(b.code);
      }
      if (classSortBy === "PENDING_DESC") {
        const aPending =
          a.students.filter((s) => s.status === "PENDING").length +
          (a.materialOrders ?? []).filter(isOrderPendingApproval).length;
        const bPending =
          b.students.filter((s) => s.status === "PENDING").length +
          (b.materialOrders ?? []).filter(isOrderPendingApproval).length;
        const diff = bPending - aPending;
        return diff !== 0 ? diff : a.code.localeCompare(b.code);
      }
      return a.code.localeCompare(b.code);
    });

  const activeClassFilterCount =
    (classSearch.trim() !== "" ? 1 : 0) +
    (classStatusFilter !== "ALL" ? 1 : 0) +
    (classFocusFilter !== "ALL" ? 1 : 0) +
    (classSortBy !== "CODE_ASC" ? 1 : 0);

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role={banner.type === "err" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Bảng tổng hợp người vừa mua / đơn mới nhất ngay trên đầu Quản lý lớp học phần */}
      {allManageableOrders.length > 0 && (
        <motion.section
          data-testid="recent-class-orders-feed"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm space-y-3"
        >
          <div
            data-pet-avoid="true"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-amber-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Sinh viên vừa mua &amp; đăng ký lớp mới nhất ({allManageableOrders.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Hiển thị trực tiếp ai vừa đăng ký lớp nào, nguồn đăng ký, ảnh bill đính kèm và duyệt 1 chạm — không cần tìm từng lớp.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <AdminPiiMaskToggle />
              <button
                type="button"
                onClick={() => setOrderFeedFilter("all")}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  orderFeedFilter === "all"
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Mới nhất ({allManageableOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setOrderFeedFilter("pending")}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  orderFeedFilter === "pending"
                    ? "bg-amber-600 text-white"
                    : "border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                }`}
              >
                Chờ duyệt ({pendingOrdersTotal})
              </button>
              <button
                type="button"
                onClick={() => setOrderFeedFilter("bill")}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  orderFeedFilter === "bill"
                    ? "bg-indigo-700 text-white"
                    : "border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
                }`}
              >
                Có ảnh bill ({billOrdersTotal})
              </button>
            </div>
          </div>

          {visibleTopOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
              Không có đơn nào trong mục lọc này.
            </div>
          ) : (
            <div>
              <div className="hidden lg:grid lg:grid-cols-[minmax(150px,1.05fr)_minmax(175px,1.2fr)_minmax(240px,1.8fr)_minmax(200px,1.35fr)_minmax(150px,auto)] gap-3 px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Mã đơn &amp; Lớp</span>
                <span>Sinh viên</span>
                <span>Liên hệ</span>
                <span>Trạng thái &amp; Học phí</span>
                <span className="text-right">Thao tác</span>
              </div>
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1 fbu-palette-scroll">
                {visibleTopOrders.map(({ cls, order }) => {
                  const stMeta = MATERIAL_ORDER_STATUS_META[order.status];
                  const busy = busyTopOrderId === order.id;
                  const parsed = parseBuyerContact(order.buyerContact);
                  const rawPhone = parsed.phone || null;
                  const rawEmail = parsed.email?.trim() || null;
                  const displayBuyerName = masked
                    ? maskDisplayName(order.buyerName)
                    : order.buyerName;
                  const displayStudentCode = order.studentCode
                    ? masked
                      ? maskStudentCode(order.studentCode)
                      : order.studentCode
                    : null;
                  const displayPhone = rawPhone
                    ? masked
                      ? maskPhone(rawPhone)
                      : rawPhone
                    : null;
                  const displayEmail = rawEmail
                    ? masked
                      ? maskEmail(rawEmail)
                      : rawEmail
                    : null;
                  const rawFallback =
                    parsed.legacyText ||
                    order.buyerContact ||
                    "Chưa có thông tin";
                  const displayFallback = masked
                    ? maskPiiInText(rawFallback)
                    : rawFallback;
                  const createdAtText = new Date(
                    order.createdAt
                  ).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  });

                  return (
                    <div
                      key={`top-feed-${order.id}`}
                      className={`grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-[minmax(150px,1.05fr)_minmax(175px,1.2fr)_minmax(240px,1.8fr)_minmax(200px,1.35fr)_minmax(150px,auto)] lg:items-center rounded-xl border px-3.5 py-2.5 text-xs ${
                        order.status === "PENDING"
                          ? "border-amber-200 bg-amber-50/40"
                          : "border-slate-200 bg-slate-50/40"
                      }`}
                    >
                      {/* Col 1: Mã đơn & Lớp */}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold text-blue-700">
                            {order.orderCode}
                          </span>
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-900">
                            {order.primaryClassCode || cls.code}
                            {order.extraClassCode
                              ? `+${order.extraClassCode}`
                              : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] tabular-nums text-slate-500">
                          <Clock className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate">{createdAtText}</span>
                        </div>
                      </div>

                      {/* Col 2: Sinh viên */}
                      <div className="min-w-0 space-y-1">
                        <div
                          className="flex items-center gap-1.5 min-w-0"
                          title={displayBuyerName}
                        >
                          <User className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          <span className="truncate font-bold text-slate-900">
                            {displayBuyerName}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">
                          {displayStudentCode ? (
                            <span>
                              {formatStudentOrAccountCodeLabel(order.studentCode)}:{" "}
                              {displayStudentCode}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                        {order.sourceLabel &&
                          order.status !== "CANCELLED" &&
                          order.approvalStatus !== "REJECTED" && (
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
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
                      </div>

                      {/* Col 3: Liên hệ */}
                      <div className="min-w-0 space-y-1">
                        {rawPhone || rawEmail ? (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <Phone className="h-3 w-3 shrink-0 text-emerald-600" />
                              {displayPhone && rawPhone ? (
                                masked ? (
                                  <span className="font-mono font-bold text-slate-900">
                                    {displayPhone}
                                  </span>
                                ) : (
                                  <>
                                    <a
                                      href={`tel:${rawPhone}`}
                                      className="font-mono font-bold text-slate-900 hover:text-blue-700 hover:underline"
                                    >
                                      {displayPhone}
                                    </a>
                                    <a
                                      href={`https://zalo.me/${rawPhone}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100"
                                    >
                                      <MessageCircle className="h-2.5 w-2.5" />
                                      <span>Mở Zalo</span>
                                    </a>
                                  </>
                                )
                              ) : (
                                <span className="italic text-slate-400">
                                  Chưa có SĐT
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Mail className="h-3 w-3 shrink-0 text-blue-600" />
                              {displayEmail && rawEmail ? (
                                masked ? (
                                  <span
                                    className="break-all font-semibold text-blue-800 leading-snug"
                                    title={displayEmail}
                                  >
                                    {displayEmail}
                                  </span>
                                ) : (
                                  <a
                                    href={`mailto:${rawEmail}`}
                                    title={displayEmail}
                                    className="break-all font-semibold text-blue-800 leading-snug hover:underline"
                                  >
                                    {displayEmail}
                                  </a>
                                )
                              ) : (
                                <span className="italic text-slate-400">
                                  Chưa có Gmail
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-slate-600 truncate">
                            Liên hệ:{" "}
                            <strong
                              className={
                                parsed.isMissingLegacy
                                  ? "font-normal italic text-slate-400"
                                  : ""
                              }
                            >
                              {displayFallback}
                            </strong>
                          </div>
                        )}
                      </div>

                      {/* Col 4: Trạng thái & Học phí */}
                      {(() => {
                        const isRejectedOrder = order.approvalStatus === "REJECTED";
                        return (
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                                  order.userRole === "TEACHER" || order.userRole === "ADMIN"
                                    ? "border-rose-300 bg-rose-50 text-rose-800"
                                    : isRejectedOrder
                                    ? "border-rose-300 bg-rose-50 text-rose-800"
                                    : stMeta.badgeCls
                                }`}
                              >
                                {order.userRole === "TEACHER" || order.userRole === "ADMIN"
                                  ? "Cần chủ web xử lý thủ công"
                                  : isRejectedOrder
                                  ? "Đã từ chối"
                                  : stMeta.label}
                              </span>{" "}
                              <span className="font-bold text-amber-700 whitespace-nowrap">
                                {formatMaterialPriceVnd(order.amountVnd)}
                              </span>
                            </div>
                            {(isOrderApprovedOrEnrolled(order) ||
                              order.status === "CANCELLED" ||
                              isRejectedOrder ||
                              (order.siblingConfirmedOrderCodes?.length ?? 0) > 0 ||
                              order.userRole === "TEACHER" ||
                              order.userRole === "ADMIN" ||
                              isOrderPendingApproval(order) ||
                              (order.paymentConfirmed &&
                                (order.amountVnd ?? 0) > 0)) && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isOrderApprovedOrEnrolled(order) &&
                                  order.userRole !== "TEACHER" &&
                                  order.userRole !== "ADMIN" && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 whitespace-nowrap">
                                      <UserCheck className="h-3 w-3" />
                                      Đã vào lớp
                                    </span>
                                  )}
                                {(order.userRole === "TEACHER" ||
                                  order.userRole === "ADMIN") && (
                                  <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800 leading-snug">
                                    {`Gắn TK ${order.userRole === "ADMIN" ? "Admin" : "Giảng viên"}: chưa tạo ghi danh SV — cần chủ web xử lý thủ công`}{" "}
                                  </span>
                                )}
                                {isRejectedOrder &&
                                  order.status === "CONFIRMED" &&
                                  (order.amountVnd ?? 0) > 0 && (
                                    <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 whitespace-nowrap">
                                      Đã TT — giữ lịch sử hoàn/đổi
                                    </span>
                                  )}
                                {(order.status === "CANCELLED" ||
                                  isRejectedOrder) && (
                                  <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 whitespace-nowrap">
                                    Đơn này chưa mở lớp{" "}
                                  </span>
                                )}
                                {(order.siblingConfirmedOrderCodes?.length ?? 0) > 0 && (
                                  <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900 leading-snug">
                                    {`Khác đơn đã xác nhận: ${order.siblingConfirmedOrderCodes!.join(", ")} (2 đơn riêng)`}{" "}
                                  </span>
                                )}
                                {order.status === "CONFIRMED" &&
                                  order.approvalStatus === "PENDING" && (
                                    <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 whitespace-nowrap">
                                      Chờ duyệt mở lớp
                                    </span>
                                  )}
                                {order.paymentConfirmed &&
                                  (order.amountVnd ?? 0) > 0 &&
                                  order.status !== "CANCELLED" &&
                                  !isRejectedOrder && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 whitespace-nowrap">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Đã báo CK
                                    </span>
                                  )}
                              </div>
                            )}
                            {isRejectedOrder && order.rejectionReason && (
                              <div className="text-[11px] font-medium text-rose-700 break-words">
                                Lý do:{" "}
                                {masked
                                  ? maskPiiInText(order.rejectionReason)
                                  : order.rejectionReason}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Col 5: Thao tác */}
                      <div
                        data-pet-avoid="true"
                        className="flex flex-wrap items-center gap-1.5 md:col-span-2 lg:col-span-1 lg:justify-end"
                      >
                        {order.hasBill && order.billUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewBill({
                                orderCode: order.orderCode,
                                buyerName: displayBuyerName,
                                billUrl: order.billUrl!,
                              })
                            }
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            <span>Xem bill</span>
                          </button>
                        )}
                        {canManage(cls) && isOrderPendingApproval(order) && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTopFeedApprove(cls, order)}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                              <span>Duyệt 1 chạm</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              data-testid="reject-order-btn"
                              data-order-code={order.orderCode}
                              onClick={() => openRejectOrderModal(cls, order)}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Từ chối</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openClassWorkspace(cls, "materials")}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <span>Mở lớp {cls.code}</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </motion.section>
      )}

      {/* Tạo lớp học phần mới */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.22,
          delay: 0.06,
          ease: "easeOut",
        }}
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
      >
        <div className="flex items-center gap-2 text-slate-900">
          <Plus className="h-5 w-5 text-blue-700" />
          <h2 className="text-base font-bold">Tạo lớp học phần mới</h2>
        </div>

        <form
          onSubmit={handleCreateClass}
          noValidate
          className="mt-4 grid gap-3 sm:grid-cols-12"
        >
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mã lớp
              {createErrors.code && (
                <span className="ml-0.5 text-red-600">*</span>
              )}
            </label>
            <motion.div animate={createCodeCtrl}>
              <input
                type="text"
                value={newCode}
                onChange={(e) => {
                  setNewCode(e.target.value);
                  if (createErrors.code) {
                    setCreateErrors((prev) => ({ ...prev, code: undefined }));
                  }
                }}
                placeholder="VD: TA1-K12"
                className={`w-full rounded-xl border px-3 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-500 outline-none transition-colors ${
                  createErrors.code
                    ? "border-red-500 bg-red-50/30 focus:border-red-600"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
            </motion.div>
            <SlideErrorText message={createErrors.code} />
          </div>

          <div className="sm:col-span-5">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tên lớp học phần
              {createErrors.name && (
                <span className="ml-0.5 text-red-600">*</span>
              )}
            </label>
            <motion.div animate={createNameCtrl}>
              <input
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (createErrors.name) {
                    setCreateErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder="VD: Tiếng Anh 1 – Nhóm 2"
                className={`w-full rounded-xl border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 outline-none transition-colors ${
                  createErrors.name
                    ? "border-red-500 bg-red-50/30 focus:border-red-600"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
            </motion.div>
            <SlideErrorText message={createErrors.name} />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Sĩ số tối đa
              {createErrors.maxCapacity && (
                <span className="ml-0.5 text-red-600">*</span>
              )}
            </label>
            <motion.div animate={createCapCtrl}>
              <input
                type="text"
                inputMode="numeric"
                value={newMaxCapacity}
                onChange={(e) => {
                  setNewMaxCapacity(e.target.value);
                  if (createErrors.maxCapacity) {
                    setCreateErrors((prev) => ({
                      ...prev,
                      maxCapacity: undefined,
                    }));
                  }
                }}
                className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition-colors ${
                  createErrors.maxCapacity
                    ? "border-red-500 bg-red-50/30 focus:border-red-600"
                    : "border-slate-300 focus:border-blue-600"
                }`}
              />
            </motion.div>
            <SlideErrorText message={createErrors.maxCapacity} />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Trạng thái
            </label>
            <AnimatedSelect
              ariaLabel="Trạng thái lớp mới"
              size="md"
              value={newIsOpen ? "OPEN" : "CLOSED"}
              onChange={(v) => setNewIsOpen(v === "OPEN")}
              options={[
                { value: "OPEN", label: "Đang mở" },
                { value: "CLOSED", label: "Đã đóng" },
              ]}
            />
          </div>

          <div className="sm:col-span-12">
            <button
              type="submit"
              disabled={creating}
              className="ux-sheen-btn inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-600 active:scale-[0.97] disabled:opacity-60"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{creating ? "Đang tạo..." : "Tạo lớp học phần"}</span>
            </button>
          </div>
        </form>
      </motion.section>

      {/* Danh sách lớp học phần */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.22,
          delay: 0.12,
          ease: "easeOut",
        }}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-slate-900">
              <GraduationCap className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold">Danh sách lớp học phần</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Nhấn trực tiếp vào lớp bất kỳ để xem sinh viên xin vào lớp &amp; các bài tập / đề kiểm tra đã giao.
            </p>
          </div>
          <Link
            href="/teacher/students"
            className="group inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <span>Xem danh sách sinh viên theo lớp</span>
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-150 group-hover:translate-x-1"
            >
              →
            </span>
          </Link>
        </div>

        {/* Thanh bộ lọc hiện đại + thẻ số lượng lớp + icon mắt ẩn/hiện PII */}
        <div className="mb-4 flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <span
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold tabular-nums ${
              activeClassFilterCount > 0
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            <GraduationCap
              className={`h-3.5 w-3.5 shrink-0 ${
                activeClassFilterCount > 0 ? "text-blue-600" : "text-blue-600"
              }`}
            />
            <span>
              {activeClassFilterCount > 0
                ? `Khớp ${filteredClasses.length} / ${classes.length} lớp`
                : `${classes.length} lớp`}
            </span>
          </span>

          <div className="relative min-w-0 flex-1 basis-full sm:basis-[220px] lg:basis-auto lg:min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={classSearch}
              onChange={(e) => setClassSearch(e.target.value)}
              placeholder={
                props.isAdmin
                  ? "Tìm lớp / giảng viên…"
                  : "Tìm mã lớp hoặc tên lớp…"
              }
              className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
            />
            {classSearch && (
              <button
                type="button"
                onClick={() => setClassSearch("")}
                aria-label="Xóa từ khóa tìm kiếm lớp"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:w-auto lg:flex-nowrap lg:items-center">
            <AnimatedSelect<"ALL" | "OPEN" | "CLOSED">
              ariaLabel="Lọc trạng thái lớp"
              size="sm"
              value={classStatusFilter}
              onChange={setClassStatusFilter}
              className="w-full lg:w-auto lg:min-w-[140px]"
              options={[
                { value: "ALL", label: "Tất cả trạng thái" },
                { value: "OPEN", label: "Đang mở" },
                { value: "CLOSED", label: "Đã đóng" },
              ]}
            />
            <AnimatedSelect<
              | "ALL"
              | "NEEDS_ATTENTION"
              | "HAS_EXAMS"
              | "NO_EXAMS"
              | "FULL"
              | "MINE"
            >
              ariaLabel="Lọc tình trạng lớp"
              size="sm"
              value={classFocusFilter}
              onChange={setClassFocusFilter}
              className="w-full lg:w-auto lg:min-w-[165px]"
              options={[
                { value: "ALL", label: "Tất cả tình trạng" },
                {
                  value: "NEEDS_ATTENTION",
                  label: "Cần xử lý (chờ duyệt / đơn)",
                },
                { value: "HAS_EXAMS", label: "Đã giao bài tập" },
                { value: "NO_EXAMS", label: "Chưa giao bài tập" },
                { value: "FULL", label: "Đã đủ sĩ số" },
                ...(props.isAdmin
                  ? [{ value: "MINE" as const, label: "Lớp tôi phụ trách" }]
                  : []),
              ]}
            />
            <AnimatedSelect<
              "CODE_ASC" | "STUDENTS_DESC" | "EXAMS_DESC" | "PENDING_DESC"
            >
              ariaLabel="Sắp xếp danh sách lớp"
              size="sm"
              value={classSortBy}
              onChange={setClassSortBy}
              className="w-full lg:w-auto lg:min-w-[155px]"
              options={[
                { value: "CODE_ASC", label: "Mã lớp (A → Z)" },
                { value: "STUDENTS_DESC", label: "Sĩ số nhiều nhất" },
                { value: "EXAMS_DESC", label: "Nhiều bài giao nhất" },
                { value: "PENDING_DESC", label: "Ưu tiên cần duyệt" },
              ]}
            />
          </div>

          {activeClassFilterCount > 0 && (
            <button
              type="button"
              onClick={resetClassFilters}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.97]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Xóa lọc ({activeClassFilterCount})</span>
            </button>
          )}

          <AdminPiiMaskToggle iconOnly />
        </div>

        {classes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Chưa có lớp học phần nào.
          </div>
        ) : filteredClasses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">
              Không tìm thấy lớp học phần nào phù hợp với bộ lọc hiện tại.
            </p>
            <button
              type="button"
              onClick={resetClassFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Xóa bộ lọc</span>
            </button>
          </div>
        ) : (
          <>
          {/* Thẻ lớp gọn trên điện thoại (< md), tránh phải kéo ngang 7 cột */}
          <div className="space-y-3 md:hidden">
            {filteredClasses.map((cls, idx) => {
              const editable = canManage(cls);
              const activeCount = getClassActiveCount(cls);
              const isFull = activeCount >= cls.maxCapacity;
              const pendingCount = cls.students.filter(
                (s) => s.status === "PENDING"
              ).length;
              const pendingOrdersCount = (cls.materialOrders ?? []).filter(
                isOrderPendingApproval
              ).length;
              const isJustCreated = cls.id === recentlyCreatedId;

              return (
                <article
                  key={`mobile-${cls.id}`}
                  data-testid={`class-card-mobile-${cls.code}`}
                  className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                    isJustCreated
                      ? "border-blue-300 bg-blue-50/70"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-400">
                          #{idx + 1}
                        </span>
                        <span className="rounded-md bg-blue-100 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                          {cls.code}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            cls.isOpen
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {cls.isOpen ? "Đang mở" : "Đã đóng"}
                        </span>
                      </div>
                      <div className="break-words text-sm font-bold leading-snug text-slate-900">
                        {editable ? (
                          <button
                            type="button"
                            onClick={() => openClassWorkspace(cls, "all")}
                            className="text-left hover:text-blue-700"
                          >
                            {formatClassDisplayName(cls.name, cls.code)}
                          </button>
                        ) : (
                          formatClassDisplayName(cls.name, cls.code)
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 break-words">
                        Phụ trách:{" "}
                        {cls.teacher
                          ? `${masked ? maskDisplayName(cls.teacher.fullName) : cls.teacher.fullName} (${masked ? maskStudentCode(cls.teacher.username) : cls.teacher.username})`
                          : "Chưa gán"}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold tabular-nums ${
                        isFull
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-slate-200 bg-white text-slate-800"
                      }`}
                    >
                      Sĩ số: {activeCount}/{cls.maxCapacity}
                    </span>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                      {cls.examCount} bài giao
                    </span>
                    {isFull && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                        Đủ sĩ số
                      </span>
                    )}
                    {pendingCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        {pendingCount} chờ duyệt
                      </span>
                    )}
                    {pendingOrdersCount > 0 && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {pendingOrdersCount} đơn mua
                      </span>
                    )}
                  </div>

                  {editable ? (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2.5">
                      <button
                        type="button"
                        onClick={() => openStudentManager(cls)}
                        className="inline-flex flex-1 min-w-[96px] items-center justify-center gap-1 rounded-lg bg-blue-50 px-2.5 py-2 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span>Sinh viên</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openExamManager(cls)}
                        className="inline-flex flex-1 min-w-[116px] items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <BookOpen className="h-3.5 w-3.5 shrink-0" />
                        <span>Bài giao</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(cls)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestDelete(cls)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-[11px] font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  ) : (
                    <div className="border-t border-slate-200/80 pt-2">
                      <span
                        data-testid={`class-readonly-badge-${cls.code}`}
                        className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600"
                      >
                        Chỉ xem
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/80">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-3 whitespace-nowrap">STT</th>
                  <th className="px-3 py-3 whitespace-nowrap">Mã lớp</th>
                  <th className="px-3 py-3 whitespace-nowrap">Tên lớp học phần</th>
                  <th className="px-3 py-3 whitespace-nowrap">Sĩ số</th>
                  <th className="px-3 py-3 whitespace-nowrap">Trạng thái</th>
                  <th className="px-3 py-3 whitespace-nowrap">Bài giao</th>
                  <th className="px-3 py-3 text-center whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <AnimatePresence initial={false}>
                  {filteredClasses.map((cls, idx) => {
                    const editable = canManage(cls);
                    const activeCount = getClassActiveCount(cls);
                    const isFull = activeCount >= cls.maxCapacity;
                    const pendingCount = cls.students.filter(
                      (s) => s.status === "PENDING"
                    ).length;
                    const pendingOrdersCount = (cls.materialOrders ?? []).filter(
                      isOrderPendingApproval
                    ).length;
                    const isJustCreated = cls.id === recentlyCreatedId;
                    const rowDelay = hasMountedRows
                      ? 0
                      : Math.min(idx * 0.04, 0.36);

                    return (
                      <motion.tr
                        key={cls.id}
                        layout
                        initial={
                          hasMountedRows
                            ? { opacity: 0, y: -12 }
                            : { opacity: 0, y: 8 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          transition: { duration: 0.2, ease: "easeOut" },
                        }}
                        transition={{
                          duration: 0.22,
                          delay: rowDelay,
                          ease: "easeOut",
                        }}
                        onClick={
                          editable
                            ? (e) => {
                                if (
                                  e.target instanceof Element &&
                                  e.target.closest(
                                    "button, a, input, select, textarea, label"
                                  )
                                ) {
                                  return;
                                }
                                const selection = window.getSelection();
                                if (
                                  selection &&
                                  selection.toString().trim().length > 0 &&
                                  selection.anchorNode &&
                                  e.currentTarget.contains(selection.anchorNode)
                                ) {
                                  return;
                                }
                                openClassWorkspace(cls, "all");
                              }
                            : undefined
                        }
                        data-testid={`class-row-${cls.code}`}
                        className={`transition-colors duration-200 ${
                          editable ? "group cursor-pointer" : ""
                        } ${
                          isJustCreated
                            ? "bg-blue-50"
                            : editable
                            ? "hover:bg-blue-50/40"
                            : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="px-3 py-3 text-xs font-semibold tabular-nums text-slate-500 whitespace-nowrap">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs font-bold text-blue-700 whitespace-nowrap">
                          {editable ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openClassWorkspace(cls, "all");
                              }}
                              aria-label={`Mở quản lý sinh viên và bài giao lớp ${cls.code} — ${formatClassDisplayName(cls.name, cls.code)}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              <span>{cls.code}</span>
                              <ChevronRight className="h-3.5 w-3.5 text-blue-500 opacity-0 -translate-x-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-x-0" />
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <span>{cls.code}</span>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 min-w-[220px]">
                          {editable ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openClassWorkspace(cls, "all");
                              }}
                              className="cursor-pointer text-left font-medium text-slate-900 transition-colors hover:text-blue-700 group-hover:text-blue-700 focus-visible:outline-none focus-visible:underline"
                            >
                              {formatClassDisplayName(cls.name, cls.code)}
                            </button>
                          ) : (
                            <div className="font-medium text-slate-900">
                              {formatClassDisplayName(cls.name, cls.code)}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500">
                            Phụ trách:{" "}
                            {cls.teacher
                              ? `${masked ? maskDisplayName(cls.teacher.fullName) : cls.teacher.fullName} (${masked ? maskStudentCode(cls.teacher.username) : cls.teacher.username})`
                              : "Chưa gán"}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              isFull ? "text-red-700" : "text-slate-800"
                            }
                          >
                            {activeCount} / {cls.maxCapacity}
                          </span>
                          {isFull && (
                            <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                              Đủ sĩ số
                            </span>
                          )}
                          {pendingCount > 0 && (
                            <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              {pendingCount} chờ duyệt
                            </span>
                          )}
                          {pendingOrdersCount > 0 && (
                            <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              {pendingOrdersCount} đơn mua
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 transition-colors duration-200 ${
                              cls.isOpen
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {cls.isOpen ? "Đang mở" : "Đã đóng"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {editable ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openExamManager(cls);
                              }}
                              title="Nhấn để xem các bài tập đã giao cho lớp"
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 transition hover:bg-indigo-100"
                            >
                              <BookOpen className="h-3 w-3" />
                              <span>{cls.examCount} bài</span>
                            </button>
                          ) : (
                            <span>{cls.examCount} bài</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {!editable ? (
                            <span
                              data-testid={`class-readonly-badge-${cls.code}`}
                              className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600"
                            >
                              Chỉ xem
                            </span>
                          ) : (
                            <div className="inline-flex flex-wrap lg:flex-nowrap items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStudentManager(cls);
                                }}
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 hover:brightness-105 active:scale-[0.97]"
                              >
                                <Users className="h-3.5 w-3.5" />
                                <span>Sinh viên</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`class-exams-btn-${cls.code}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openExamManager(cls);
                                }}
                                title="Xem và quản lý các bài tập đã giao cho lớp này"
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 transition-all duration-150 hover:bg-indigo-100 hover:brightness-105 active:scale-[0.97]"
                              >
                                <BookOpen className="h-3.5 w-3.5" />
                                <span>Quản lý bài giao</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(cls);
                                }}
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-all duration-150 hover:bg-slate-100 hover:brightness-105 active:scale-[0.97]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Sửa</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRequestDelete(cls);
                                }}
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 transition-all duration-150 hover:bg-red-50 hover:brightness-105 active:scale-[0.97]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
          </>
        )}
      </motion.section>

      {/* Modal sửa toàn bộ thông tin lớp */}
      <AnimatePresence>
        {editingClass && (
          <motion.div
            key="edit-class-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/50 p-3 sm:p-4"
          >
            <motion.form
              ref={editClassModalRef}
              role="dialog"
              aria-modal="true"
              data-scroll-lock-surface="true"
              onSubmit={handleSaveEdit}
              noValidate
              initial={{ opacity: 0, scale: 0.93, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 4 }}
              transition={{ duration: 0.2, ease: UX_SPRING }}
              className="fbu-modal-panel w-full min-w-0 max-w-2xl max-h-[min(90dvh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl bg-white p-6 shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-slate-900">
                  <Pencil className="h-4 w-4 text-blue-700" />
                  <h3 className="text-base font-bold">
                    Chỉnh sửa lớp học phần ({editingClass.code})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingClass(null)}
                  aria-label="Đóng hộp thoại chỉnh sửa lớp học phần"
                  className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-3">
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mã lớp
                      {editErrors.code && (
                        <span className="ml-0.5 text-red-600">*</span>
                      )}
                    </label>
                    <motion.div animate={editCodeCtrl}>
                      <input
                        type="text"
                        value={editCode}
                        onChange={(e) => {
                          setEditCode(e.target.value);
                          if (editErrors.code) {
                            setEditErrors((prev) => ({
                              ...prev,
                              code: undefined,
                            }));
                          }
                        }}
                        className={`min-h-[42px] w-full rounded-xl border px-3.5 py-2 text-sm font-mono text-slate-900 outline-none transition-colors ${
                          editErrors.code
                            ? "border-red-500 bg-red-50/30 focus:border-red-600"
                            : "border-slate-300 focus:border-blue-600"
                        }`}
                      />
                    </motion.div>
                    <SlideErrorText message={editErrors.code} />
                  </div>

                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Sĩ số tối đa
                      {editErrors.maxCapacity && (
                        <span className="ml-0.5 text-red-600">*</span>
                      )}
                    </label>
                    <motion.div animate={editCapCtrl}>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editMaxCapacity}
                        onChange={(e) => {
                          setEditMaxCapacity(e.target.value);
                          if (editErrors.maxCapacity) {
                            setEditErrors((prev) => ({
                              ...prev,
                              maxCapacity: undefined,
                            }));
                          }
                        }}
                        className={`min-h-[42px] w-full rounded-xl border px-3.5 py-2 text-sm tabular-nums text-slate-900 outline-none transition-colors ${
                          editErrors.maxCapacity
                            ? "border-red-500 bg-red-50/30 focus:border-red-600"
                            : "border-slate-300 focus:border-blue-600"
                        }`}
                      />
                    </motion.div>
                    <SlideErrorText message={editErrors.maxCapacity} />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Hiện có: {editingClass.students.length} sinh viên
                    </p>
                  </div>

                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Trạng thái
                    </label>
                    <AnimatedSelect
                      ariaLabel="Trạng thái lớp"
                      size="md"
                      className="w-full"
                      value={editIsOpen ? "OPEN" : "CLOSED"}
                      onChange={(v) => setEditIsOpen(v === "OPEN")}
                      options={[
                        { value: "OPEN", label: "Đang mở" },
                        { value: "CLOSED", label: "Đã đóng" },
                      ]}
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tên lớp học phần
                    {editErrors.name && (
                      <span className="ml-0.5 text-red-600">*</span>
                    )}
                  </label>
                  <motion.div animate={editNameCtrl}>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => {
                        setEditName(e.target.value);
                        if (editErrors.name) {
                          setEditErrors((prev) => ({
                            ...prev,
                            name: undefined,
                          }));
                        }
                      }}
                      className={`min-h-[42px] w-full rounded-xl border px-3.5 py-2 text-sm text-slate-900 outline-none transition-colors ${
                        editErrors.name
                          ? "border-red-500 bg-red-50/30 focus:border-red-600"
                          : "border-slate-300 focus:border-blue-600"
                      }`}
                    />
                  </motion.div>
                  <SlideErrorText message={editErrors.name} />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingClass(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-600 hover:brightness-105 active:scale-[0.97] disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{savingEdit ? "Đang lưu..." : "Lưu"}</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal xác nhận xóa lớp học phần */}
      <AnimatePresence>
        {confirmDeleteClass && (
          <motion.div
            key="delete-class-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/50 p-3 sm:p-4"
          >
            <motion.div
              ref={deleteClassModalRef}
              role="dialog"
              aria-modal="true"
              data-scroll-lock-surface="true"
              initial={{ opacity: 0, scale: 0.93, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 4 }}
              transition={{ duration: 0.2, ease: UX_SPRING }}
              className="fbu-modal-panel w-full min-w-0 max-w-md max-h-[min(90dvh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl bg-white p-6 shadow-xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-red-700">
                  <Trash2 className="h-5 w-5" />
                  <h3 className="text-base font-bold text-slate-900">
                    Xác nhận xóa lớp học phần
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={deletingId === confirmDeleteClass.id}
                  onClick={() => setConfirmDeleteClass(null)}
                  aria-label="Đóng hộp thoại xác nhận xóa lớp"
                  className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 text-sm text-slate-600">
                Bạn có chắc muốn xóa lớp{" "}
                <strong className="font-mono text-slate-900">
                  {confirmDeleteClass.code}
                </strong>{" "}
                ({confirmDeleteClass.name})? Thao tác này không thể hoàn tác.
              </p>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingId === confirmDeleteClass.id}
                  onClick={() => setConfirmDeleteClass(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={deletingId === confirmDeleteClass.id}
                  onClick={() => handleConfirmDelete(confirmDeleteClass)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-red-500 active:scale-[0.97] disabled:opacity-60"
                >
                  {deletingId === confirmDeleteClass.id && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>
                    {deletingId === confirmDeleteClass.id
                      ? "Đang xóa..."
                      : "Xác nhận xóa"}
                  </span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal quản lý lớp học phần: Phần 1 (Sinh viên xin vào lớp & danh sách) + Phần 2 (Bài tập / đề kiểm tra đã giao theo môn) */}
      <AnimatePresence>
        {managingClass && (
          <motion.div
            key="manage-students-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/55 p-4 pt-5 sm:p-6"
          >
            <motion.div
              ref={manageClassModalRef}
              role="dialog"
              aria-modal="true"
              data-scroll-lock-surface="true"
              initial={{ opacity: 0, scale: 0.93, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 4 }}
              transition={{ duration: 0.2, ease: UX_SPRING }}
              className="fbu-modal-panel relative flex max-h-[min(88dvh,calc(100dvh-2.5rem))] w-full min-w-0 max-w-5xl flex-col overflow-visible overscroll-contain rounded-2xl bg-white shadow-2xl"
            >
              {/* Nút X tròn nổi nửa ngoài – nửa trong ở góc trên phải khung modal */}
              <button
                type="button"
                onClick={() => setManagingClassId(null)}
                aria-label="Đóng khung quản lý lớp học"
                data-testid="class-manage-modal-close"
                className="absolute -top-3.5 -right-3.5 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-slate-200 bg-white text-slate-700 shadow-lg transition hover:scale-105 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <X className="h-4.5 w-4.5 stroke-[2.5]" />
              </button>

              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl p-4 sm:p-6">
              <div className="shrink-0 space-y-3 border-b border-slate-200 pb-3.5">
                <div className="min-w-0 pr-4">
                  <h3 className="break-words text-base font-extrabold leading-snug text-slate-900 sm:text-lg">
                    {modalSectionMode === "exams"
                      ? `Quản lý bài giao lớp ${managingClass.code} — ${formatClassDisplayName(managingClass.name, managingClass.code)}`
                      : modalSectionMode === "students"
                      ? `Sinh viên lớp ${managingClass.code} — ${formatClassDisplayName(managingClass.name, managingClass.code)}`
                      : modalSectionMode === "materials"
                      ? `Tài liệu & Yêu cầu mua lớp ${managingClass.code} — ${formatClassDisplayName(managingClass.name, managingClass.code)}`
                      : `Lớp ${managingClass.code} — ${formatClassDisplayName(managingClass.name, managingClass.code)}`}
                  </h3>
                </div>

                {/* Thanh 5 thông số lớp: 2 hàng chia đều trên điện thoại (2 + 3), 1 hàng 5 cột đều trên laptop */}
                <div
                  data-testid="class-modal-stats-grid"
                  className="grid grid-cols-6 gap-1.5 sm:grid-cols-5 sm:gap-2"
                >
                  <div className="col-span-3 sm:col-span-1 rounded-xl border border-slate-200/90 bg-slate-50/80 px-2.5 py-1.5 text-center">
                    <div className="text-[10px] font-semibold text-slate-500">
                      Sĩ số
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-extrabold tabular-nums ${
                        managingClass.students.length >=
                        managingClass.maxCapacity
                          ? "text-red-700"
                          : "text-slate-900"
                      }`}
                    >
                      {managingClass.students.length} /{" "}
                      {managingClass.maxCapacity}
                    </div>
                  </div>
                  <div className="col-span-3 sm:col-span-1 rounded-xl border border-slate-200/90 bg-slate-50/80 px-2.5 py-1.5 text-center">
                    <div className="text-[10px] font-semibold text-slate-500">
                      Trạng thái
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-extrabold ${
                        managingClass.isOpen
                          ? "text-emerald-700"
                          : "text-slate-600"
                      }`}
                    >
                      {managingClass.isOpen ? "Đang mở" : "Đã đóng"}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-center">
                    <div className="text-[10px] font-semibold text-slate-500">
                      Đã duyệt
                    </div>
                    <div className="mt-0.5 text-xs font-extrabold text-emerald-700 tabular-nums">
                      {
                        managingClass.students.filter(
                          (s) => s.status === "ACTIVE"
                        ).length
                      }
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-xl border border-amber-200 bg-amber-50 px-2 py-1.5 text-center">
                    <div className="text-[10px] font-semibold text-slate-500">
                      Chờ duyệt
                    </div>
                    <div className="mt-0.5 text-xs font-extrabold text-amber-700 tabular-nums">
                      {pendingStudentsInModal.length}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-center">
                    <div className="text-[10px] font-semibold text-slate-500">
                      Bài đã giao
                    </div>
                    <div className="mt-0.5 text-xs font-extrabold text-indigo-700 tabular-nums">
                      {managingClass.exams.length} bài
                    </div>
                  </div>
                </div>

                {/* Thanh chọn phần: "Tất cả" full-width hàng trên + 3 thẻ Phần 1/2/3 chia đều 3 cột bên dưới trên mobile; 4 cột đều 1 hàng trên laptop */}
                <div
                  data-testid="class-modal-section-tabs"
                  className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setModalSectionMode("all")}
                    className={`col-span-3 sm:col-span-1 inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      modalSectionMode === "all"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>Tất cả (3 phần)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalSectionMode("students")}
                    className={`relative flex min-h-[48px] sm:min-h-[36px] flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-xl px-2 py-1.5 text-center text-[11px] sm:text-xs font-bold leading-tight transition ${
                      modalSectionMode === "students"
                        ? "bg-blue-700 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 shrink-0" />
                      <span>Phần 1</span>
                    </span>
                    <span className="text-[10.5px] sm:text-xs font-semibold opacity-90 whitespace-nowrap">
                      SV ({managingClass.students.length})
                    </span>
                    {pendingStudentsInModal.length > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800">
                        {pendingStudentsInModal.length} chờ
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalSectionMode("exams")}
                    className={`flex min-h-[48px] sm:min-h-[36px] flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-xl px-2 py-1.5 text-center text-[11px] sm:text-xs font-bold leading-tight transition ${
                      modalSectionMode === "exams"
                        ? "bg-indigo-700 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5 shrink-0" />
                      <span>Phần 2</span>
                    </span>
                    <span className="text-[10.5px] sm:text-xs font-semibold opacity-90 whitespace-nowrap">
                      Bài giao ({managingClass.exams.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalSectionMode("materials")}
                    className={`flex min-h-[48px] sm:min-h-[36px] flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-xl px-2 py-1.5 text-center text-[11px] sm:text-xs font-bold leading-tight transition ${
                      modalSectionMode === "materials"
                        ? "bg-amber-600 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span>Phần 3</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10.5px] sm:text-xs font-semibold opacity-90 whitespace-nowrap">
                      <span>
                        Tài liệu ({(managingClass.materials ?? []).length})
                      </span>
                      {(managingClass.materialOrders ?? []).filter(
                        isOrderPendingApproval
                      ).length > 0 && (
                        <span className="fbu-count-badge rounded-full px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums">
                          {
                            (managingClass.materialOrders ?? []).filter(
                              isOrderPendingApproval
                            ).length
                          }
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              </div>

              {modalErr && (
                <div
                  role="alert"
                  className="mt-4 shrink-0 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{modalErr}</span>
                </div>
              )}

              <div className="mt-4 min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto pr-1 space-y-6 fbu-palette-scroll">
                {(modalSectionMode === "all" ||
                  modalSectionMode === "students") && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <Users className="h-4 w-4 text-blue-700" />
                        <span>
                          Phần 1 · Sinh viên xin vào lớp &amp; danh sách học tập
                        </span>
                      </h4>
                      <span className="text-[11px] text-slate-500">
                        Nhấn vào trạng thái để duyệt / hoàn tác nhanh
                      </span>
                    </div>

                    {/* Khối riêng: những sinh viên đang muốn xin vào lớp (PENDING) */}
                    {pendingStudentsInModal.length > 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                            <Clock className="h-4 w-4 text-amber-700" />
                            <span>
                              Sinh viên muốn xin vào lớp {managingClass.code} (
                              {pendingStudentsInModal.length} chờ duyệt)
                            </span>
                          </div>
                          {canManage(managingClass) && (
                            <button
                              type="button"
                              disabled={batchApprovingPending}
                              onClick={() =>
                                void handleBatchApprovePendingInClass(
                                  pendingStudentsInModal.map((p) => p.id)
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-50"
                            >
                              {batchApprovingPending ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {batchApprovingPending
                                  ? "Đang duyệt..."
                                  : `Duyệt tất cả (${pendingStudentsInModal.length})`}
                              </span>
                            </button>
                          )}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {pendingStudentsInModal.map((st) => (
                            <div
                              key={`pending-req-${st.id}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-slate-900">
                                  {masked ? maskDisplayName(st.fullName) : st.fullName}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  MSV: {masked ? maskStudentCode(st.username) : st.username}
                                </div>
                              </div>
                              <StudentApprovalTogglePill
                                student={st}
                                canEdit={canManage(managingClass)}
                                busy={Boolean(busyStatusMap[st.id])}
                                pulsing={lastToggledStatusId === st.id}
                                onToggle={() =>
                                  void handleToggleStudentApproval(st)
                                }
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600">
                        Yêu cầu xin vào lớp: hiện không có sinh viên mới đang ở trạng thái Chờ duyệt.
                      </div>
                    )}

                    {/* Thêm sinh viên vào lớp */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <UserPlus className="h-4 w-4 text-blue-700" />
                          Thêm sinh viên vào lớp {managingClass.code}
                        </span>
                        {managingClass.students.length >=
                          managingClass.maxCapacity && (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                            Lớp đã đủ sĩ số
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <div className="relative min-w-0 sm:col-span-4">
                          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder="Lọc theo MSV hoặc họ tên..."
                            className="w-full min-w-0 rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs outline-none focus:border-blue-600"
                          />
                        </div>

                        <div className="min-w-0 sm:col-span-4">
                          <AnimatedSelect
                            ariaLabel="Chọn sinh viên cần thêm"
                            size="sm"
                            value={selectedStudentIdToAdd}
                            onChange={setSelectedStudentIdToAdd}
                            options={[
                              {
                                value: "",
                                label: `-- Chọn sinh viên cần thêm (${candidateStudents.length} phù hợp) --`,
                              },
                              ...candidateStudents.map((st) => {
                                const curClasses =
                                  classCodesByStudentId.get(st.id) || [];
                                return {
                                  value: st.id,
                                  label: `${
                                    masked ? maskStudentCode(st.username) : st.username
                                  } — ${
                                    masked ? maskDisplayName(st.fullName) : st.fullName
                                  } (${
                                    curClasses.length === 0
                                      ? "Chưa xếp lớp"
                                      : `Đang ở ${curClasses.join(", ")}`
                                  })`,
                                };
                              }),
                            ]}
                          />
                        </div>

                        <div className="min-w-0 sm:col-span-2">
                          <input
                            type="number"
                            min={1}
                            max={99999}
                            value={addStudentOrder}
                            onChange={(e) => setAddStudentOrder(e.target.value)}
                            placeholder="STT (tùy chọn)"
                            className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-blue-600"
                          />
                        </div>

                        <div className="min-w-0 sm:col-span-2">
                          <button
                            type="button"
                            disabled={
                              !selectedStudentIdToAdd ||
                              busyStudentAction === "add"
                            }
                            onClick={handleAddStudent}
                            className="w-full rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-600 active:scale-[0.97] disabled:opacity-50"
                          >
                            {busyStudentAction === "add"
                              ? "Đang thêm..."
                              : "+ Thêm"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Danh sách sinh viên hiện có trong lớp */}
                    <div className="max-h-[340px] overflow-x-auto overflow-y-auto rounded-xl border border-slate-200 fbu-palette-scroll">
                      <table className="w-full text-left text-sm">
                        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                          <tr>
                            <th
                              className="px-3 py-2.5 whitespace-nowrap"
                              title="STT do sinh viên tự khai khi đăng ký (giữ nguyên số gốc, không tự đổi số)"
                            >
                              STT tự khai
                            </th>
                            <th className="px-3 py-2.5 whitespace-nowrap">MSV</th>
                            <th className="px-3 py-2.5 whitespace-nowrap">Họ và tên</th>
                            <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái</th>
                            <th className="px-3 py-2.5 whitespace-nowrap">Chuyển sang lớp khác</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Xóa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredModalEnrolledStudents.length === 0 ? (
                            <tr>
                              <td
                                colSpan={6}
                                className="px-4 py-6 text-center text-xs text-slate-500"
                              >
                                {managingClass.students.length === 0
                                  ? "Lớp học phần này chưa có sinh viên nào."
                                  : "Không có sinh viên nào trong lớp khớp từ khóa tìm kiếm."}
                              </td>
                            </tr>
                          ) : (
                            filteredModalEnrolledStudents.map((st) => {
                              const busyStatus = Boolean(busyStatusMap[st.id]);
                              const busyTransfer =
                                busyStudentAction === `transfer:${st.id}`;
                              const busyRemove =
                                busyStudentAction === `remove:${st.id}`;
                              return (
                                <tr key={st.id}>
                                  <td className="px-3 py-2.5 text-xs">
                                    <InlineStudentOrderCell
                                      classId={managingClass.id}
                                      studentId={st.id}
                                      studentOrder={st.studentOrder}
                                      displayOrder={st.displayOrder}
                                      maxCapacity={managingClass.maxCapacity}
                                      canEdit={canManage(managingClass)}
                                      onSaved={(newOrder, message) => {
                                        setClasses((prev) =>
                                          prev.map((cls) =>
                                            cls.id === managingClass.id
                                              ? {
                                                  ...cls,
                                                  students: cls.students.map(
                                                    (item) =>
                                                      item.id === st.id
                                                        ? {
                                                            ...item,
                                                            studentOrder:
                                                              newOrder,
                                                          }
                                                        : item
                                                  ),
                                                }
                                              : cls
                                          )
                                        );
                                        setModalErr("");
                                        setBanner({ type: "ok", text: message });
                                        showToast(message, "ok");
                                      }}
                                      onError={(errText) =>
                                        setModalErr(errText)
                                      }
                                    />
                                  </td>
                                  <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                                    {masked ? maskStudentCode(st.username) : st.username}
                                  </td>
                                  <td className="px-3 py-2.5 text-xs font-medium text-slate-800 whitespace-nowrap">
                                    {masked ? maskDisplayName(st.fullName) : st.fullName}
                                  </td>
                                  <td className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap">
                                    <StudentApprovalTogglePill
                                      student={st}
                                      canEdit={canManage(managingClass)}
                                      busy={busyStatus}
                                      pulsing={lastToggledStatusId === st.id}
                                      testId={`student-status-toggle-${st.username}`}
                                      onToggle={() =>
                                        void handleToggleStudentApproval(st)
                                      }
                                    />
                                  </td>
                                  <td className="px-3 py-2.5 whitespace-nowrap">
                                    <div className="flex items-center gap-1.5">
                                      <AnimatedSelect
                                        ariaLabel="Chọn lớp chuyển đến"
                                        size="xs"
                                        value={transferTargets[st.id] || ""}
                                        onChange={(val) =>
                                          setTransferTargets((prev) => ({
                                            ...prev,
                                            [st.id]: val,
                                          }))
                                        }
                                        className="w-[155px]"
                                        minMenuWidth={185}
                                        options={[
                                          { value: "", label: "-- Chọn lớp --" },
                                          ...targetClassesForModal.map((tc) => ({
                                            value: tc.id,
                                            label: `${tc.code} (${
                                              tc.students.filter(
                                                (stItem) => stItem.status === "ACTIVE"
                                              ).length
                                            }/${tc.maxCapacity}${!tc.isOpen ? " · Đóng" : ""})`,
                                          })),
                                        ]}
                                      />
                                      <button
                                        type="button"
                                        disabled={
                                          !transferTargets[st.id] ||
                                          busyTransfer
                                        }
                                        onClick={() => {
                                          const tid = transferTargets[st.id];
                                          const tCls =
                                            targetClassesForModal.find(
                                              (c) => c.id === tid
                                            );
                                          if (!tCls) return;
                                          setConfirmTransfer({
                                            student: st,
                                            targetClassId: tCls.id,
                                            targetClassCode: tCls.code,
                                          });
                                        }}
                                        className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition-all duration-150 hover:bg-blue-100 active:scale-[0.97] disabled:opacity-50"
                                      >
                                        <ArrowRightLeft className="h-3 w-3 shrink-0" />
                                        <span>
                                          {busyTransfer
                                            ? "Đang chuyển..."
                                            : "Chuyển"}
                                        </span>
                                      </button>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      disabled={busyRemove}
                                      onClick={() => setConfirmRemoveStudent(st)}
                                      className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 transition-all duration-150 hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                                    >
                                      <UserMinus className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        {busyRemove
                                          ? "Đang xóa..."
                                          : "Xóa khỏi lớp"}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    {confirmRemoveStudent && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-950">
                        <span>
                          Cảnh báo: Bạn chắc chắn muốn xóa sinh viên{" "}
                          <strong>
                            {masked
                              ? maskDisplayName(confirmRemoveStudent.fullName)
                              : confirmRemoveStudent.fullName}{" "}
                            (
                            {masked
                              ? maskStudentCode(confirmRemoveStudent.username)
                              : confirmRemoveStudent.username}
                            )
                          </strong>{" "}
                          khỏi lớp <strong>{managingClass.code}</strong>? Hệ thống sẽ đánh dấu{" "}
                          <strong>Đã rời lớp</strong> (các bài kiểm tra đã nộp trước đó vẫn giữ nguyên điểm &amp; lịch sử).
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveStudent(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyStudentAction)}
                            onClick={async () => {
                              const target = confirmRemoveStudent;
                              setConfirmRemoveStudent(null);
                              await handleRemoveStudent(target);
                            }}
                            className="rounded-lg bg-red-700 px-3 py-1 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            Xác nhận xóa khỏi lớp
                          </button>
                        </div>
                      </div>
                    )}

                    {(managingClass.departures?.length ?? 0) > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">
                        <div className="mb-2 font-bold text-slate-700">
                          Lịch sử sinh viên đã rời lớp (
                          {managingClass.departures?.length})
                        </div>
                        <div className="max-h-36 space-y-1.5 overflow-y-auto">
                          {managingClass.departures?.map((dep) => (
                            <div
                              key={dep.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-1.5"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                  Đã rời lớp
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {masked ? maskDisplayName(dep.fullName) : dep.fullName}
                                </span>
                                <span className="font-mono text-slate-500">
                                  ({masked ? maskStudentCode(dep.username) : dep.username})
                                </span>
                                {dep.attemptsCount > 0 && (
                                  <span className="text-[11px] text-amber-800">
                                    · giữ {dep.attemptsCount} bài làm cũ
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-500">
                                {new Date(dep.leftAt).toLocaleString("vi-VN", {
                                  timeZone: "Asia/Ho_Chi_Minh",
                                })}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {confirmTransfer && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-300 bg-blue-50 p-3.5 text-xs text-blue-950">
                        <span>
                          Xác nhận chuyển{" "}
                          <strong>
                            {masked
                              ? maskDisplayName(confirmTransfer.student.fullName)
                              : confirmTransfer.student.fullName}{" "}
                            (
                            {masked
                              ? maskStudentCode(confirmTransfer.student.username)
                              : confirmTransfer.student.username}
                            )
                          </strong>{" "}
                          từ <strong>{managingClass.code}</strong> sang{" "}
                          <strong>{confirmTransfer.targetClassCode}</strong>?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmTransfer(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyStudentAction)}
                            onClick={async () => {
                              const pending = confirmTransfer.student;
                              setConfirmTransfer(null);
                              await handleTransferStudent(pending);
                            }}
                            className="rounded-lg bg-blue-700 px-3 py-1 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            Xác nhận chuyển
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* PHẦN 2: Bài tập / đề kiểm tra đã được giao trong lớp (hiển thị đúng theo môn) */}
                {(modalSectionMode === "all" ||
                  modalSectionMode === "exams") && (
                  <section
                    data-testid="class-assigned-exams-section"
                    className={`space-y-3.5 ${
                      modalSectionMode === "all"
                        ? "border-t border-slate-200 pt-5"
                        : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <BookOpen className="h-4 w-4 text-indigo-700" />
                        <span>
                          Phần 2 ·{" "}
                          {formatClassAssignedExamsHeading(managingClass.exams)}{" "}
                          đã giao cho lớp {managingClass.code} (
                          {managingClass.exams.length} bài)
                        </span>
                      </h4>
                      <span className="text-[11px] text-slate-500">
                        Nhấn vào từng bài để xem chi tiết, câu hỏi và kết quả làm bài
                      </span>
                    </div>

                    {/* Tìm kiếm & Giao thêm bài cho lớp */}
                    <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5 sm:grid-cols-12">
                      <div className="relative min-w-0 sm:col-span-5">
                        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={examSearch}
                          onChange={(e) => setExamSearch(e.target.value)}
                          placeholder="Tìm bài đã giao theo tên hoặc mã đề..."
                          className="w-full min-w-0 rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs outline-none focus:border-indigo-600"
                        />
                      </div>

                      <div className="min-w-0 sm:col-span-5">
                        <AnimatedSelect
                          ariaLabel="Chọn bài kiểm tra để giao thêm"
                          size="sm"
                          value={selectedExamIdToAdd}
                          onChange={setSelectedExamIdToAdd}
                          options={[
                            {
                              value: "",
                              label:
                                assignableExamsForModal.length > 0
                                  ? `-- Chọn bài kiểm tra để giao thêm (${assignableExamsForModal.length} khả dụng) --`
                                  : "-- Toàn bộ bài của bạn đã được giao cho lớp này --",
                            },
                            ...assignableExamsForModal.map((ex) => ({
                              value: ex.id,
                              label: `[${ex.shareCode}] ${ex.title} (${ex.questionCount} câu)`,
                            })),
                          ]}
                        />
                      </div>

                      <div className="min-w-0 sm:col-span-2">
                        <button
                          type="button"
                          disabled={
                            !selectedExamIdToAdd ||
                            busyStudentAction === "assign-exam"
                          }
                          onClick={() => void handleAssignExamToClass()}
                          className="w-full rounded-xl bg-indigo-700 px-3 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-indigo-600 active:scale-[0.97] disabled:opacity-50"
                        >
                          {busyStudentAction === "assign-exam"
                            ? "Đang giao..."
                            : "+ Giao bài"}
                        </button>
                      </div>
                    </div>

                    {filteredModalExams.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                        {managingClass.exams.length === 0
                          ? `Lớp ${managingClass.code} chưa được giao bài tập / đề kiểm tra nào.`
                          : "Không có bài tập nào khớp từ khóa tìm kiếm."}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredModalExams.map((ex, eIdx) => {
                          const statusMeta = EXAM_STATUS_META[ex.status];
                          const isExpanded = expandedExamId === ex.id;
                          const isPracticeMode =
                            ex.revealMode === "PRACTICE_IMMEDIATE";
                          const busyUnassign =
                            busyStudentAction === `unassign-exam:${ex.id}`;
                          return (
                            <div
                              key={ex.id}
                              data-testid={`class-exam-card-${ex.shareCode}`}
                              className={`overflow-hidden rounded-xl border bg-white transition-colors ${
                                isExpanded
                                  ? "border-indigo-300 ring-2 ring-indigo-500/10"
                                  : "border-slate-200 hover:border-indigo-200"
                              }`}
                            >
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() =>
                                  setExpandedExamId(isExpanded ? null : ex.id)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setExpandedExamId(isExpanded ? null : ex.id);
                                  }
                                }}
                                className="flex flex-col gap-2.5 p-3.5 cursor-pointer transition-colors hover:bg-slate-50/70 sm:p-4"
                              >
                                {/* Hàng 1: STT + Mã đề bên trái · Trạng thái + Chế độ + Mũi tên mở rộng bên phải */}
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className="inline-flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-md bg-slate-100 px-1.5 font-mono text-[11px] font-extrabold text-slate-600">
                                      #{eIdx + 1}
                                    </span>
                                    <span className="shrink-0 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                                      {ex.shareCode}
                                    </span>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${statusMeta.cls}`}
                                    >
                                      {statusMeta.label}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                                        isPracticeMode
                                          ? "border-purple-200 bg-purple-50 text-purple-800"
                                          : "border-blue-200 bg-blue-50 text-blue-800"
                                      }`}
                                    >
                                      {isPracticeMode ? "Ôn tập" : "Kiểm tra"}
                                    </span>
                                    <ChevronDown
                                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                                        isExpanded
                                          ? "rotate-180 text-indigo-600"
                                          : ""
                                      }`}
                                    />
                                  </div>
                                </div>

                                {/* Hàng 2: Ảnh bìa (desktop) + Tên đề + 3 ô thông số chia đều + GV tạo + cụm nút hành động */}
                                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                                  <div className="flex min-w-0 flex-1 items-start gap-3">
                                    {ex.coverImageUrl && (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={ex.coverImageUrl}
                                        alt={`Ảnh bìa: ${ex.title}`}
                                        loading="lazy"
                                        decoding="async"
                                        className="hidden h-12 w-20 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover sm:block"
                                      />
                                    )}
                                    <div className="min-w-0 flex-1 space-y-2">
                                      <div className="break-words text-sm font-extrabold leading-snug text-slate-900 sm:text-[15px]">
                                        {ex.title}
                                      </div>

                                      {/* 3 ô thông số chia đều 3 cột trên mobile, hàng chip gọn trên desktop */}
                                      <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
                                        <span className="inline-flex items-center justify-center rounded-lg border border-slate-200/90 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 tabular-nums">
                                          {ex.questionCount} câu hỏi
                                        </span>
                                        <span className="inline-flex items-center justify-center rounded-lg border border-slate-200/90 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 tabular-nums">
                                          {ex.durationMinutes} phút
                                        </span>
                                        <span
                                          className="inline-flex items-center justify-center rounded-lg border border-slate-200/90 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 tabular-nums"
                                          title={
                                            (ex.testAttemptCount ?? 0) > 0
                                              ? `Đã tách ${ex.testAttemptCount} lượt test`
                                              : undefined
                                          }
                                        >
                                          {ex.attemptCount} lượt làm
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600">
                                        <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                        <span className="min-w-0 truncate">
                                          GV tạo:{" "}
                                          <strong className="font-semibold text-slate-800">
                                            {masked
                                              ? maskDisplayName(
                                                  ex.creator.fullName
                                                )
                                              : ex.creator.fullName}
                                          </strong>{" "}
                                          <span className="font-mono text-[11px] text-slate-500">
                                            (
                                            {masked
                                              ? maskStudentCode(
                                                  ex.creator.username
                                                )
                                              : ex.creator.username}
                                            )
                                          </span>
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {(ex.canOpen || ex.canEdit) && (
                                    <div
                                      className={`${
                                        ex.canOpen && ex.canEdit
                                          ? "grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center"
                                          : "flex flex-wrap items-center gap-2 sm:shrink-0"
                                      }`}
                                    >
                                      {ex.canEdit && ex.status === "DRAFT" && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setConfirmPublishExam(ex);
                                          }}
                                          title="Chuyển bài nháp thành bài làm cho sinh viên"
                                          data-testid={`class-publish-draft-${ex.shareCode}`}
                                          className="col-span-2 sm:col-span-1 inline-flex h-9 sm:h-8 items-center justify-center gap-1.5 rounded-xl sm:rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-700"
                                        >
                                          <Send className="h-3.5 w-3.5" />
                                          <span>Xuất bản</span>
                                        </button>
                                      )}
                                      {ex.canOpen && (
                                        <RouteActionLink
                                          href={`/teacher/exams/${ex.id}/results`}
                                          stopPropagation
                                          icon={<BarChart3 className="h-3.5 w-3.5 shrink-0" />}
                                          label={<span className="whitespace-nowrap">Xem kết quả</span>}
                                          pendingLabel="Đang mở..."
                                          className="inline-flex h-9 sm:h-8 w-full sm:w-auto items-center justify-center gap-1 rounded-xl sm:rounded-lg border border-blue-200 bg-blue-50 px-2 sm:px-3 text-[11.5px] sm:text-xs font-bold text-blue-700 transition hover:bg-blue-100"
                                        />
                                      )}
                                      {ex.canEdit && (
                                        <RouteActionLink
                                          href={`/teacher/exams/${ex.id}/edit`}
                                          stopPropagation
                                          icon={<FileText className="h-3.5 w-3.5 shrink-0" />}
                                          label={<span className="whitespace-nowrap">Xem đề &amp; Sửa</span>}
                                          pendingLabel="Đang mở..."
                                          className="inline-flex h-9 sm:h-8 w-full sm:w-auto items-center justify-center gap-1 rounded-xl sm:rounded-lg border border-slate-200 bg-white px-2 sm:px-3 text-[11.5px] sm:text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                                        />
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{
                                      duration: 0.18,
                                      ease: UX_EASE,
                                    }}
                                    className="overflow-hidden border-t border-slate-100 bg-slate-50/75"
                                  >
                                    <div className="space-y-2.5 p-3.5 sm:p-4 text-xs">
                                      {/* Lưới thông số chi tiết 2 cột đều trên mobile, 6 cột gọn 1 hàng trên laptop */}
                                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                                        <div className="rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 sm:col-span-1">
                                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                            Môn học
                                          </div>
                                          <div className="mt-0.5 break-words text-xs font-bold text-slate-900">
                                            {ex.subject}
                                          </div>
                                        </div>
                                        <div className="rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 sm:col-span-1">
                                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                            Hiển thị
                                          </div>
                                          <div className="mt-0.5 break-words text-xs font-bold text-slate-900">
                                            {ex.displayMode === "ONE_BY_ONE"
                                              ? "Từng câu một"
                                              : "Tất cả cùng lúc"}
                                          </div>
                                        </div>
                                        <div className="rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 sm:col-span-1">
                                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                            Mở đề
                                          </div>
                                          <div className="mt-0.5 break-words text-xs font-bold text-slate-900">
                                            {formatDateTimeVi(ex.openAt)}
                                          </div>
                                        </div>
                                        <div className="rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 sm:col-span-1">
                                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                            Đóng đề
                                          </div>
                                          <div className="mt-0.5 break-words text-xs font-bold text-slate-900">
                                            {formatDateTimeVi(ex.closeAt)}
                                          </div>
                                        </div>
                                        <div className="col-span-2 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 sm:col-span-2">
                                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                            Giới hạn / ngày
                                          </div>
                                          <div className="mt-0.5 break-words text-xs font-bold text-slate-900">
                                            Thường {STANDARD_STUDENT_DAILY_MAX_ATTEMPTS} · Premium{" "}
                                            {PREMIUM_STUDENT_DAILY_MAX_ATTEMPTS}{" "}
                                            <span className="font-medium text-slate-500">
                                              (lưu đề: {ex.maxAttempts})
                                            </span>
                                          </div>
                                        </div>
                                      </div>

                                      {(!ex.canOpen || ex.canEdit) && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                                          {!ex.canOpen ? (
                                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                                              Bài của GV khác (chưa chia sẻ quyền sửa)
                                            </span>
                                          ) : (
                                            <span className="text-[11px] text-slate-500">
                                              {(ex.testAttemptCount ?? 0) > 0
                                                ? `Đã tách riêng ${ex.testAttemptCount} lượt làm thử từ TK Test.`
                                                : "Gỡ khỏi lớp vẫn giữ nguyên lịch sử bài làm của sinh viên."}
                                            </span>
                                          )}
                                          {ex.canEdit && (
                                            <button
                                              type="button"
                                              disabled={busyUnassign}
                                              onClick={() =>
                                                setConfirmRemoveExam(ex)
                                              }
                                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                              <span>
                                                {busyUnassign
                                                  ? "Đang gỡ..."
                                                  : "Gỡ khỏi lớp"}
                                              </span>
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {confirmPublishExam && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950">
                        <span>
                          Chuyển bài nháp{" "}
                          <strong>{confirmPublishExam.title}</strong> (
                          {confirmPublishExam.questionCount} câu) thành bài làm cho sinh viên trong lớp{" "}
                          <strong>{managingClass.code}</strong> ngay?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmPublishExam(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyStudentAction)}
                            onClick={async () => {
                              const target = confirmPublishExam;
                              setConfirmPublishExam(null);
                              await handlePublishClassExam(target);
                            }}
                            className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Chuyển thành bài làm
                          </button>
                        </div>
                      </div>
                    )}

                    {confirmRemoveExam && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-950">
                        <span>
                          Bạn muốn gỡ bài{" "}
                          <strong>{confirmRemoveExam.title}</strong> khỏi danh sách bài giao của lớp{" "}
                          <strong>{managingClass.code}</strong>? (Các lượt làm bài trước đó của sinh viên vẫn được giữ nguyên).
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveExam(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyStudentAction)}
                            onClick={async () => {
                              const target = confirmRemoveExam;
                              setConfirmRemoveExam(null);
                              await handleUnassignExamFromClass(target);
                            }}
                            className="rounded-lg bg-red-700 px-3 py-1 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            Xác nhận gỡ khỏi lớp
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* PHẦN 3: Tài liệu lớp công khai trên trang chủ & Yêu cầu mua tài liệu */}
                {(modalSectionMode === "all" ||
                  modalSectionMode === "materials") && (
                  <div
                    className={
                      modalSectionMode === "all"
                        ? "border-t border-slate-200 pt-5"
                        : ""
                    }
                  >
                    <TeacherClassMaterialsSection
                      key={managingClass.id}
                      cls={{
                        id: managingClass.id,
                        code: managingClass.code,
                        name: managingClass.name,
                        materialPurchaseEnabled:
                          managingClass.materialPurchaseEnabled ?? true,
                        materialPrice: managingClass.materialPrice ?? null,
                        materialPaymentNote:
                          managingClass.materialPaymentNote ?? null,
                        materials: managingClass.materials ?? [],
                        materialOrders: managingClass.materialOrders ?? [],
                      }}
                      canEdit={canManage(managingClass)}
                      highlightOrderCode={props.initialOrderCode}
                      onError={(err) => setModalErr(err)}
                      onPatchClass={(patch) =>
                        setClasses((prev) =>
                          prev.map((item) =>
                            item.id === managingClass.id
                              ? { ...item, ...patch }
                              : item
                          )
                        )
                      }
                    />
                  </div>
                )}
              </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Modal xác nhận từ chối đơn/yêu cầu vào lớp */}
      <AnimatePresence>
        {confirmRejectOrder && (() => {
          const { cls, order } = confirmRejectOrder;
          const isBusy = busyTopOrderId === order.id;
          const isPaid =
            (order.amountVnd ?? 0) > 0 &&
            (order.paymentConfirmed || order.status === "CONFIRMED");
          const modalBuyerName = masked
            ? maskDisplayName(order.buyerName)
            : order.buyerName;
          const modalStudentCode = order.studentCode
            ? masked
              ? maskStudentCode(order.studentCode)
              : order.studentCode
            : null;
          const classCodesLabel = order.extraClassCode
            ? `${order.primaryClassCode || cls.code} + ${order.extraClassCode}`
            : order.primaryClassCode || cls.code;

          return (
            <motion.div
              key="reject-order-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="fbu-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-4"
            >
              <motion.div
                ref={rejectOrderModalRef}
                role="dialog"
                aria-modal="true"
                data-testid="reject-order-confirm-modal"
                data-scroll-lock-surface="true"
                initial={{ opacity: 0, scale: 0.93, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 4 }}
                transition={{ duration: 0.2, ease: UX_SPRING }}
                className="fbu-modal-panel w-full min-w-0 max-w-md max-h-[min(90dvh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200/80 bg-rose-50 text-rose-600">
                      <XCircle className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold leading-snug text-slate-900">
                        Xác nhận từ chối yêu cầu
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Mã đơn{" "}
                        <span className="font-mono font-semibold text-slate-700">
                          {order.orderCode}
                        </span>{" "}
                        · {formatMaterialPriceVnd(order.amountVnd)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmRejectOrder(null)}
                    aria-label="Đóng hộp thoại từ chối"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-700">
                  <div className="break-words">
                    <span className="text-slate-500">Sinh viên: </span>
                    <strong className="font-semibold text-slate-900">
                      {modalBuyerName}
                    </strong>
                    {modalStudentCode && (
                      <span className="font-mono text-slate-600">
                        {" "}
                        ({formatStudentOrAccountCodeLabel(order.studentCode)}:{" "}
                        {modalStudentCode})
                      </span>
                    )}
                  </div>
                  <div className="break-words">
                    <span className="text-slate-500">Lớp học phần: </span>
                    <strong className="font-mono font-semibold text-blue-700">
                      {classCodesLabel}
                    </strong>
                    <span className="text-slate-700">
                      {" "}
                      — {formatClassDisplayName(cls.name, cls.code)}
                    </span>
                  </div>
                </div>

                {isPaid && (
                  <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                    Đơn này đã báo thanh toán/xác nhận tiền. Hệ thống sẽ{" "}
                    <strong>giữ nguyên lịch sử thanh toán</strong> để Admin xử lý
                    hoàn/đổi khi cần.
                  </p>
                )}

                <div className="mt-3.5">
                  <label
                    htmlFor="reject-order-reason-input"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Lý do từ chối (không bắt buộc)
                  </label>
                  <input
                    id="reject-order-reason-input"
                    data-testid="reject-order-reason-input"
                    type="text"
                    maxLength={300}
                    disabled={isBusy}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="VD: Chưa đúng lớp, thông tin chưa khớp..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-600"
                  />
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  Không xóa tài khoản sinh viên, không ảnh hưởng lớp khác, sinh
                  viên có thể đăng ký lại. Hệ thống chỉ gửi thông báo trên web
                  (không gửi Gmail).
                </p>

                {rejectModalErr && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{rejectModalErr}</span>
                  </div>
                )}

                <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmRejectOrder(null)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    data-testid="confirm-reject-order-btn"
                    onClick={() => void handleConfirmTopFeedReject()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-rose-700 active:scale-[0.97] disabled:opacity-60"
                  >
                    {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>
                      {isBusy ? "Đang từ chối..." : "Xác nhận từ chối"}
                    </span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      <BillPreviewModal
        target={previewBill}
        onClose={() => setPreviewBill(null)}
      />
    </div>
  );
}
