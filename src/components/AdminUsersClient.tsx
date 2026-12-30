"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Role, UserStatus } from "@prisma/client";
import {
  AlertCircle,
  Ban,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  AlertTriangle,
  X,
  XCircle,
} from "lucide-react";
import {
  ADMIN_USERS_NO_MAJOR_FILTER,
  CONFLICT_ROLE_LABELS,
  FBU_MAJOR_OPTIONS,
  normalizeAdminMajorInput,
  type AdminCreateConflictItem,
} from "@/lib/admin-user-shared";
import { formatClassDisplayName } from "@/lib/class-materials";
import { AnimatePresence, motion } from "framer-motion";
import { AnimatedModal, PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { AnimatedSelect } from "./AnimatedSelect";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";
import { sanitizeExcelCell } from "@/lib/excel-safe";
import {
  maskDisplayName,
  maskEmail,
  maskPhone,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";
import { useAdminPiiMask } from "@/lib/use-admin-pii-mask";
import { dispatchNotificationSummary } from "@/lib/notification-sync";
import { AdminPiiMaskToggle } from "./AdminPiiMaskToggle";

export interface AdminUserRow {
  id: string;
  fullName: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  major?: string | null;
  role: Role;
  status: UserStatus;
  isDefaultPassword: boolean;
  mustChangePassword?: boolean;
  isPremium?: boolean;
  premiumGrantedAt?: string | null;
  premiumExpiresAt?: string | null;
  lockedAt?: string | null;
  lockedUntil?: string | null;
  lockReason?: string | null;
  lockedById?: string | null;
  lockedByName?: string | null;
  isLockExpired?: boolean;
  deletedAt?: string | null;
  deletedById?: string | null;
  deletedByName?: string | null;
  deletedReason?: string | null;
  deletedOriginalUsername?: string | null;
  deletedOriginalEmail?: string | null;
  deletedOriginalPhone?: string | null;
  purgeAt?: string | null;
  trashDaysRemaining?: number | null;
  isPrimaryAdmin?: boolean;
  premiumBonusCoins?: number;
  adminBonusCoins?: number;
  isTestAccount?: boolean;
  showOnLeaderboard?: boolean;
  nickname?: string | null;
  isOnline?: boolean;
  lastActiveAt?: string | null;
  lastActivePath?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  enrollments: Array<{
    studentOrder?: number | null;
    class: { id: string; code: string; name: string };
  }>;
  managedClasses?: Array<{ id: string; code: string; name: string }>;
  _count: { attempts: number; createdExams: number };
}

export interface AdminClassOption {
  id: string;
  code: string;
  name: string;
  isOpen?: boolean;
  teacherId?: string | null;
  teacherName?: string | null;
}

const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Admin",
  TEACHER: "Giảng viên",
  STUDENT: "Sinh viên",
};

function formatEnrollmentLabel(e: {
  studentOrder?: number | null;
  class: { code: string };
}) {
  return e.studentOrder
    ? `${e.class.code} (STT ${e.studentOrder})`
    : e.class.code;
}

function formatDateTimeParts(iso: string | null | undefined): {
  date: string;
  time: string;
  full: string;
} | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    date: d.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "Asia/Ho_Chi_Minh",
    }),
    time: d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    }),
    full: d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
  };
}

function getCurrentTimeMs(): number {
  return new Date().getTime();
}

function toVietnamDateTimeLocalValue(date: Date): string {
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(vnMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function parseVietnamDateTimeLocalToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export interface PasswordResetRequestLog {
  id: string;
  userId: string | null;
  username: string;
  detail: string;
  createdAt: string;
  requestStatus?: "PENDING" | "COMPLETED" | "CANCELLED";
  matchedUser?: AdminUserRow | null;
}

export function AdminUsersClient(props: {
  initialUsers: AdminUserRow[];
  pendingUsers: AdminUserRow[];
  classes: AdminClassOption[];
  currentAdminId?: string;
  initialRoleFilter?: string;
  initialStatusFilter?: string;
  initialMajorFilter?: string;
  majorOptions?: string[];
  initialClassFilter?: string;
  initialTierFilter?: string;
  initialOnlineFilter?: string;
  initialSearch?: string;
  highlightUser?: string;
  page: number;
  totalPages: number;
  totalUsersCount: number;
  overallUsersCount?: number;
  trashCount?: number;
  pageSize: number;
  recentResetRequests?: PasswordResetRequestLog[];
}) {
  const { showToast } = useToast();
  const { masked } = useAdminPiiMask();
  const highlightUsername = (props.highlightUser || "").trim().toUpperCase();
  const [search, setSearch] = useState(props.initialSearch || "");

  useEffect(() => {
    if (!highlightUsername) return;
    const timer = window.setTimeout(() => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>("[data-user-username]")
      ).filter(
        (el) =>
          el.dataset.userUsername === highlightUsername &&
          el.offsetParent !== null
      );
      nodes[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlightUsername]);
  const [roleFilter, setRoleFilter] = useState<string>(
    props.initialRoleFilter || ""
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    props.initialStatusFilter || ""
  );
  const [majorFilter, setMajorFilter] = useState<string>(
    props.initialMajorFilter || ""
  );
  const [classFilter, setClassFilter] = useState<string>(
    props.initialClassFilter || ""
  );
  const [tierFilter, setTierFilter] = useState<string>(
    props.initialTierFilter || ""
  );
  const [onlineFilter, setOnlineFilter] = useState<string>(
    props.initialOnlineFilter || ""
  );
  const [syncedPropsSnapshot, setSyncedPropsSnapshot] = useState({
    initialUsers: props.initialUsers,
    pendingUsers: props.pendingUsers,
    totalUsersCount: props.totalUsersCount,
    overallUsersCount: props.overallUsersCount,
    trashCount: props.trashCount,
    totalPages: props.totalPages,
    page: props.page,
  });
  const [users, setUsers] = useState<AdminUserRow[]>(props.initialUsers);
  const [pendingUsers, setPendingUsers] = useState<AdminUserRow[]>(
    props.pendingUsers
  );
  const [totalCount, setTotalCount] = useState<number>(props.totalUsersCount);
  const [overallCount, setOverallCount] = useState<number>(
    props.overallUsersCount ?? props.totalUsersCount
  );
  const [trashCount, setTrashCount] = useState<number>(props.trashCount ?? 0);
  const [totalPages, setTotalPages] = useState<number>(props.totalPages);
  const [currentPage, setCurrentPage] = useState<number>(props.page);

  if (
    syncedPropsSnapshot.initialUsers !== props.initialUsers ||
    syncedPropsSnapshot.pendingUsers !== props.pendingUsers ||
    syncedPropsSnapshot.totalUsersCount !== props.totalUsersCount ||
    syncedPropsSnapshot.overallUsersCount !== props.overallUsersCount ||
    syncedPropsSnapshot.trashCount !== props.trashCount ||
    syncedPropsSnapshot.totalPages !== props.totalPages ||
    syncedPropsSnapshot.page !== props.page
  ) {
    setSyncedPropsSnapshot({
      initialUsers: props.initialUsers,
      pendingUsers: props.pendingUsers,
      totalUsersCount: props.totalUsersCount,
      overallUsersCount: props.overallUsersCount,
      trashCount: props.trashCount,
      totalPages: props.totalPages,
      page: props.page,
    });
    setUsers(props.initialUsers);
    setPendingUsers(props.pendingUsers);
    setTotalCount(props.totalUsersCount);
    setOverallCount(props.overallUsersCount ?? props.totalUsersCount);
    setTrashCount(props.trashCount ?? 0);
    setTotalPages(props.totalPages);
    setCurrentPage(props.page);
  }
  const [isFiltering, setIsFiltering] = useState<boolean>(false);
  const [filterError, setFilterError] = useState<string>("");
  const [committedQuery, setCommittedQuery] = useState<string>(
    (props.initialSearch || "").trim()
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef<number>(0);
  const isFirstSearchEffectRef = useRef<boolean>(true);
  const lastRequestedQueryRef = useRef<string>((props.initialSearch || "").trim());
  const filtersRef = useRef({
    search: props.initialSearch || "",
    role: props.initialRoleFilter || "",
    status: props.initialStatusFilter || "",
    major: props.initialMajorFilter || "",
    classId: props.initialClassFilter || "",
    tier: props.initialTierFilter || "",
    online: props.initialOnlineFilter || "",
    page: props.page,
  });

  useEffect(() => {
    filtersRef.current = {
      search,
      role: roleFilter,
      status: statusFilter,
      major: majorFilter,
      classId: classFilter,
      tier: tierFilter,
      online: onlineFilter,
      page: currentPage,
    };
  }, [
    search,
    roleFilter,
    statusFilter,
    majorFilter,
    classFilter,
    tierFilter,
    onlineFilter,
    currentPage,
  ]);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [batchPendingBusy, setBatchPendingBusy] = useState(false);
  const [batchRejectModal, setBatchRejectModal] = useState<{
    ids: string[];
    reason: string;
  } | null>(null);
  const [resetConfirmUser, setResetConfirmUser] = useState<AdminUserRow | null>(
    null
  );
  const [resetConfirmRequestId, setResetConfirmRequestId] = useState<
    string | null
  >(null);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequestLog[]>(
    () => props.recentResetRequests || []
  );
  const [cancellingResetId, setCancellingResetId] = useState<string | null>(
    null
  );
  const [resetPanelOpen, setResetPanelOpen] = useState(true);
  const [pendingPanelOpen, setPendingPanelOpen] = useState(true);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<AdminUserRow | null>(
    null
  );
  const [openActionMenu, setOpenActionMenu] = useState<{
    userId: string;
    top: number;
    left: number;
    placement: "bottom" | "top";
  } | null>(null);

  useEffect(() => {
    if (!openActionMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest("[data-user-action-menu]") ||
        target.closest("[data-user-action-trigger]")
      ) {
        return;
      }
      setOpenActionMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenActionMenu(null);
      }
    };
    const startScrollY = window.scrollY;
    const startScrollX = window.scrollX;
    const handleScroll = () => {
      if (
        Math.abs(window.scrollY - startScrollY) > 10 ||
        Math.abs(window.scrollX - startScrollX) > 10
      ) {
        setOpenActionMenu(null);
      }
    };
    const handleResize = () => {
      setOpenActionMenu(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
    };
  }, [openActionMenu]);

  const [syncedResetProp, setSyncedResetProp] = useState(
    props.recentResetRequests
  );
  if (syncedResetProp !== props.recentResetRequests) {
    setSyncedResetProp(props.recentResetRequests);
    setResetRequests(props.recentResetRequests || []);
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedReset = window.localStorage.getItem(
          "fbu_admin_users_reset_panel_open"
        );
        if (savedReset === "0") setResetPanelOpen(false);
        else if (savedReset === "1") setResetPanelOpen(true);

        const savedPending = window.localStorage.getItem(
          "fbu_admin_users_pending_panel_open"
        );
        if (savedPending === "0") setPendingPanelOpen(false);
        else if (savedPending === "1") setPendingPanelOpen(true);
      } catch {
        // Bỏ qua nếu trình duyệt chặn localStorage
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleResetPanel() {
    setResetPanelOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "fbu_admin_users_reset_panel_open",
          next ? "1" : "0"
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function togglePendingPanel() {
    setPendingPanelOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "fbu_admin_users_pending_panel_open",
          next ? "1" : "0"
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }
  const [giftCoinsUser, setGiftCoinsUser] = useState<AdminUserRow | null>(null);
  const [giftCoinsAmount, setGiftCoinsAmount] = useState("500");
  const [giftCoinsNote, setGiftCoinsNote] = useState("");
  const [editUser, setEditUser] = useState<AdminUserRow | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editMajor, setEditMajor] = useState("");
  const [editRole, setEditRole] = useState<Role>("STUDENT");
  const [editStatus, setEditStatus] = useState<UserStatus>("ACTIVE");
  const [editIsPremium, setEditIsPremium] = useState(false);
  const [editPremiumMode, setEditPremiumMode] = useState<"KEEP" | "DAYS" | "PERMANENT">("KEEP");
  const [editPremiumDays, setEditPremiumDays] = useState("30");
  const [editLockMode, setEditLockMode] = useState<
    "KEEP" | "MINUTES" | "HOURS" | "DAYS" | "PERMANENT"
  >("KEEP");
  const [editLockDays, setEditLockDays] = useState("3");
  const [editLockReason, setEditLockReason] = useState("");
  const [editPreviewBaseMs, setEditPreviewBaseMs] = useState<number>(0);
  const [editConfirmUnlockChecked, setEditConfirmUnlockChecked] = useState(false);
  const [editConfirmAdminChecked, setEditConfirmAdminChecked] = useState(false);
  const [editConfirmAdminUsername, setEditConfirmAdminUsername] = useState("");
  const [editConfirmAdminReason, setEditConfirmAdminReason] = useState("");
  const [editIsTestAccount, setEditIsTestAccount] = useState(false);
  const [editClassIds, setEditClassIds] = useState<string[]>([]);
  const [editCustomPassword, setEditCustomPassword] = useState("");
  const [editShowPassword, setEditShowPassword] = useState(false);
  const [editError, setEditError] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const [premiumModalUser, setPremiumModalUser] = useState<AdminUserRow | null>(null);
  const [premiumModalMode, setPremiumModalMode] = useState<"DAYS" | "PERMANENT" | "REVOKE">("DAYS");
  const [premiumModalDays, setPremiumModalDays] = useState("30");

  const [lockModalUser, setLockModalUser] = useState<AdminUserRow | null>(null);
  const [lockModalMode, setLockModalMode] = useState<"DURATION" | "UNTIL" | "PERMANENT">("DURATION");
  const [lockModalUnit, setLockModalUnit] = useState<"MINUTES" | "HOURS" | "DAYS">("DAYS");
  const [lockModalDays, setLockModalDays] = useState("3");
  const [lockModalUntil, setLockModalUntil] = useState("");
  const [lockModalReason, setLockModalReason] = useState("");
  const [lockPreviewBaseMs, setLockPreviewBaseMs] = useState<number>(0);
  const [lockConfirmAdminChecked, setLockConfirmAdminChecked] = useState(false);
  const [lockConfirmAdminUsername, setLockConfirmAdminUsername] = useState("");

  const [unlockConfirmUser, setUnlockConfirmUser] = useState<AdminUserRow | null>(
    null
  );
  const [unlockConfirmNowMs, setUnlockConfirmNowMs] = useState<number>(0);

  const [deleteReason, setDeleteReason] = useState("");
  const [deleteConfirmAdminChecked, setDeleteConfirmAdminChecked] = useState(false);
  const [deleteConfirmAdminUsername, setDeleteConfirmAdminUsername] = useState("");

  const [cancelResetConfirm, setCancelResetConfirm] =
    useState<PasswordResetRequestLog | null>(null);
  const [cancelResetClassIds, setCancelResetClassIds] = useState<string[]>([]);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Form tạo 1 tài khoản
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [major, setMajor] = useState("");
  const [role, setRole] = useState<Role>("STUDENT");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [customClassCode, setCustomClassCode] = useState("");
  const [showCustomClassInput, setShowCustomClassInput] = useState(false);
  const [classPickerQuery, setClassPickerQuery] = useState("");
  const [conflicts, setConflicts] = useState<AdminCreateConflictItem[]>([]);
  const [checkingConflicts, setCheckingConflicts] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"password" | "summary" | null>(null);
  const [createdSingleInfo, setCreatedSingleInfo] = useState<{
    username: string;
    password: string;
    fullName: string;
    role: Role;
    phone: string | null;
    email: string | null;
    major: string | null;
    assignedClasses: string[];
    teacherAssignedNotes: string[];
    emailSent: boolean;
    emailStatus: string;
    emailTarget: string | null;
  } | null>(null);

  // Import Excel/CSV
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    createdCount: number;
    errorCount: number;
    emailSentCount?: number;
    emailFailedCount?: number;
    noEmailCount?: number;
    createdAccounts: Array<{
      fullName: string;
      username: string;
      email?: string | null;
      major?: string | null;
      defaultPassword: string;
      classCode: string;
      role: Role;
      emailSent?: boolean;
      emailStatus?: string;
    }>;
    errors: Array<{ row: number; reason: string }>;
  } | null>(null);

  function buildUsersUrl(next: {
    page?: number;
    role?: string;
    status?: string;
    major?: string;
    classId?: string;
    tier?: string;
    online?: string;
    q?: string;
  }) {
    const sp = new URLSearchParams();
    const qVal = (next.q ?? filtersRef.current.search).trim();
    const rVal = (next.role ?? filtersRef.current.role).trim();
    const sVal = (next.status ?? filtersRef.current.status).trim();
    const mVal = (next.major ?? filtersRef.current.major).trim();
    const cVal = (next.classId ?? filtersRef.current.classId).trim();
    const tVal = (next.tier ?? filtersRef.current.tier).trim();
    const oVal = (next.online ?? filtersRef.current.online).trim();
    const pVal = next.page ?? 1;
    if (rVal) sp.set("role", rVal);
    if (sVal) sp.set("status", sVal);
    if (mVal) sp.set("major", mVal);
    if (cVal) sp.set("classId", cVal);
    if (tVal) sp.set("tier", tVal);
    if (oVal) sp.set("online", oVal);
    if (qVal) sp.set("q", qVal);
    if (pVal > 1) sp.set("page", String(pVal));
    const qs = sp.toString();
    return qs ? `/admin/users?${qs}` : "/admin/users";
  }

  const syncUrlSilently = useCallback(
    (next: {
      page?: number;
      role?: string;
      status?: string;
      major?: string;
      classId?: string;
      tier?: string;
      online?: string;
      q?: string;
    }) => {
      if (typeof window === "undefined") return;
      const nextUrl = buildUsersUrl(next);
      window.history.replaceState(window.history.state, "", nextUrl);
    },
    []
  );

  const fetchUsersInPlace = useCallback(
    async (next: {
      page?: number;
      role?: string;
      status?: string;
      major?: string;
      classId?: string;
      tier?: string;
      online?: string;
      q?: string;
    }) => {
      const merged = {
        page: next.page ?? filtersRef.current.page,
        role: (next.role ?? filtersRef.current.role).trim(),
        status: (next.status ?? filtersRef.current.status).trim(),
        major: (next.major ?? filtersRef.current.major).trim(),
        classId: (next.classId ?? filtersRef.current.classId).trim(),
        tier: (next.tier ?? filtersRef.current.tier).trim(),
        online: (next.online ?? filtersRef.current.online).trim(),
        q: (next.q ?? filtersRef.current.search).trim(),
      };

      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const seq = ++fetchSeqRef.current;
      lastRequestedQueryRef.current = merged.q;
      setCommittedQuery(merged.q);

      setIsFiltering(true);
      setFilterError("");

      try {
        const sp = new URLSearchParams();
        sp.set("page", String(merged.page));
        sp.set("pageSize", String(props.pageSize));
        if (merged.role) sp.set("role", merged.role);
        if (merged.status) sp.set("status", merged.status);
        if (merged.major) sp.set("major", merged.major);
        if (merged.classId) sp.set("classId", merged.classId);
        if (merged.tier) sp.set("tier", merged.tier);
        if (merged.online) sp.set("online", merged.online);
        if (merged.q) sp.set("q", merged.q);

        const res = await fetch(`/api/admin/users?${sp.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          const errPayload = await res.json().catch(() => null);
          throw new Error(
            errPayload?.error || "Không thể lọc danh sách tài khoản."
          );
        }
        const data = await res.json();
        if (seq !== fetchSeqRef.current) return;

        setUsers(data.users ?? []);
        if (Array.isArray(data.pendingUsers)) {
          setPendingUsers(data.pendingUsers);
        }
        setTotalCount(
          typeof data.totalCount === "number" ? data.totalCount : 0
        );
        if (typeof data.overallCount === "number") {
          setOverallCount(data.overallCount);
        }
        if (typeof data.trashCount === "number") {
          setTrashCount(data.trashCount);
        }
        setTotalPages(
          typeof data.totalPages === "number" ? Math.max(1, data.totalPages) : 1
        );
        setCurrentPage(typeof data.page === "number" ? data.page : merged.page);
        syncUrlSilently({
          ...merged,
          page: typeof data.page === "number" ? data.page : merged.page,
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (seq !== fetchSeqRef.current) return;
        setFilterError(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối khi lọc danh sách tài khoản."
        );
      } finally {
        if (seq === fetchSeqRef.current) {
          setIsFiltering(false);
        }
      }
    },
    [props.pageSize, syncUrlSilently]
  );

  useEffect(() => {
    if (isFirstSearchEffectRef.current) {
      isFirstSearchEffectRef.current = false;
      return;
    }
    const nextQ = search.trim();
    if (nextQ === lastRequestedQueryRef.current) {
      return;
    }
    const t = window.setTimeout(() => {
      if (search.trim() !== lastRequestedQueryRef.current) {
        void fetchUsersInPlace({ page: 1, q: search });
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [search, fetchUsersInPlace]);

  async function refreshUsers() {
    await fetchUsersInPlace({ page: filtersRef.current.page });
  }

  function handleClearAllFilters() {
    setSearch("");
    setRoleFilter("");
    setStatusFilter("");
    setMajorFilter("");
    setClassFilter("");
    setTierFilter("");
    setOnlineFilter("");
    void fetchUsersInPlace({
      page: 1,
      q: "",
      role: "",
      status: "",
      major: "",
      classId: "",
      tier: "",
      online: "",
    });
  }

  const hasConflictCheckInput =
    username.trim().length >= 2 ||
    phone.trim().replace(/\D/g, "").length >= 9 ||
    email.trim().includes("@");

  useEffect(() => {
    if (!hasConflictCheckInput) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCheckingConflicts(true);
      try {
        const res = await fetch("/api/admin/users/check-conflicts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: username.trim() || null,
            email: email.trim() || null,
            phone: phone.trim() || null,
          }),
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted) {
          setConflicts(Array.isArray(data.conflicts) ? data.conflicts : []);
        }
      } catch {
        // Ignore abort / transient check failures; authoritative check still runs on submit
      } finally {
        if (!controller.signal.aborted) {
          setCheckingConflicts(false);
        }
      }
    }, 360);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [hasConflictCheckInput, username, phone, email]);

  const activeConflicts = hasConflictCheckInput ? conflicts : [];

  function toggleClassSelection(classId: string) {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  }

  async function copyToClipboard(text: string, key: "password" | "summary") {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      showToast(
        key === "password" ? "Đã copy mật khẩu tạm!" : "Đã copy toàn bộ thông tin tài khoản!",
        "ok"
      );
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2500);
    } catch {
      showToast("Trình duyệt không hỗ trợ copy tự động, vui lòng bôi đen để copy.", "err");
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setCreatedSingleInfo(null);
    setCreating(true);
    try {
      const normalizedCustomCode = customClassCode.trim().replace(/\s+/g, "").toUpperCase();
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username,
          phone: phone.trim() || null,
          email: email.trim() || null,
          major: major.trim() || null,
          role,
          classIds: selectedClassIds,
          classCodes: normalizedCustomCode ? [normalizedCustomCode] : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data.conflicts) && data.conflicts.length > 0) {
          setConflicts(data.conflicts);
        }
        const msg = data.error || "Không thể tạo tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }

      setConflicts([]);
      setCopiedKey(null);
      setCreatedSingleInfo({
        username: data.user.username,
        password: data.initialPassword,
        fullName: data.user.fullName,
        role: data.user.role,
        phone: data.user.phone ?? null,
        email: data.user.email ?? null,
        major: data.user.major ?? null,
        assignedClasses: Array.isArray(data.assignedClasses) ? data.assignedClasses : [],
        teacherAssignedNotes: Array.isArray(data.teacherAssignedNotes)
          ? data.teacherAssignedNotes
          : [],
        emailSent: Boolean(data.emailSent),
        emailStatus: data.emailStatus || "NO_EMAIL",
        emailTarget: data.emailTarget ?? null,
      });
      setFullName("");
      setUsername("");
      setPhone("");
      setEmail("");
      setMajor("");
      setSelectedClassIds([]);
      setCustomClassCode("");
      setShowCustomClassInput(false);
      const okMsg = data.emailSent
        ? `Đã tạo tài khoản ${data.user.username} thành công và gửi mật khẩu tạm tới Gmail ${data.emailTarget}!`
        : `Đã tạo tài khoản ${data.user.username} thành công! Hãy copy mật khẩu tạm để gửi cho người dùng.`;
      setBanner({
        type: "ok",
        text: okMsg,
      });
      showToast(okMsg, "ok");
      await refreshUsers();
    } catch {
      const msg = "Lỗi kết nối máy chủ.";
      setBanner({ type: "err", text: msg });
      showToast(msg, "err");
    } finally {
      setCreating(false);
    }
  }

  async function handleImportFile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = form.elements.namedItem("importFile") as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) {
      setBanner({ type: "err", text: "Vui lòng chọn file .xlsx hoặc .csv để nhập." });
      return;
    }

    setBanner(null);
    setImportResult(null);
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/users/import", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Import thất bại.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      setImportResult(data);
      form.reset();
      if (data.createdCount === 0 && data.errorCount > 0) {
        const errMsg = `Không tạo được tài khoản nào (${data.errorCount} dòng bị lỗi). Vui lòng xem chi tiết bên dưới.`;
        setBanner({ type: "err", text: errMsg });
        showToast(errMsg, "err");
      } else {
        const emailPart =
          typeof data.emailSentCount === "number" && data.emailSentCount > 0
            ? `, đã gửi Gmail cho ${data.emailSentCount} tài khoản`
            : "";
        const errPart =
          data.errorCount > 0 ? `, ${data.errorCount} dòng lỗi đã bỏ qua` : "";
        const okMsg = `Đã tạo ${data.createdCount} tài khoản${emailPart}${errPart}.`;
        setBanner({ type: "ok", text: okMsg });
        showToast(okMsg, "ok");
      }
      await refreshUsers();
    } catch {
      const msg = "Không thể tải file lên máy chủ.";
      setBanner({ type: "err", text: msg });
      showToast(msg, "err");
    } finally {
      setImporting(false);
    }
  }

  async function runUserAction(
    userId: string,
    fn: () => Promise<void>
  ) {
    if (busyUserId) return;
    setBusyUserId(userId);
    setBanner(null);
    try {
      await fn();
    } catch {
      const msg = "Lỗi kết nối máy chủ.";
      setBanner({ type: "err", text: msg });
      showToast(msg, "err");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleApproveUser(user: AdminUserRow) {
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể duyệt tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const emailTarget = data.approvalEmailTarget || user.email || "";
      const emailHint = !emailTarget
        ? " (tài khoản chưa có Gmail nên chưa gửi thư xác nhận)."
        : data.approvalEmailSent
        ? ` Đã gửi thư tới ${emailTarget} — nhắc sinh viên kiểm tra Hộp thư chính và Spam/Thư rác, bấm "Không phải thư rác" và thêm địa chỉ gửi vào danh bạ.`
        : ` Chưa gửi được thư tới ${emailTarget} (${data.approvalEmailStatus || "chờ gửi lại trong Cài đặt > Email"}).`;
      const okMsg = `Đã duyệt tài khoản ${user.username} (${user.fullName}).${emailHint}`;
      setBanner({
        type: "ok",
        text: okMsg,
      });
      showToast(
        data.approvalEmailSent && emailTarget
          ? `Đã duyệt ${user.username} & gửi thư tới ${emailTarget}.`
          : `Đã duyệt tài khoản ${user.username}.`,
        "ok"
      );
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    });
  }

  async function handleRejectPendingUser(user: AdminUserRow) {
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể từ chối tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const okMsg = data.message || `Đã từ chối và xóa yêu cầu đăng ký ${user.username}.`;
      setBanner({
        type: "ok",
        text: okMsg,
      });
      showToast(okMsg, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    });
  }

  function openLockModal(user: AdminUserRow) {
    const nowMs = getCurrentTimeMs();
    setLockModalUser(user);
    setLockModalMode("DURATION");
    setLockModalUnit("DAYS");
    setLockModalDays("3");
    setLockPreviewBaseMs(nowMs);
    setLockModalUntil(
      toVietnamDateTimeLocalValue(new Date(nowMs + 24 * 60 * 60 * 1000))
    );
    setLockModalReason(user.lockReason || "");
    setLockConfirmAdminChecked(false);
    setLockConfirmAdminUsername("");
  }

  function openUnlockConfirmModal(user: AdminUserRow) {
    setUnlockConfirmNowMs(getCurrentTimeMs());
    setUnlockConfirmUser(user);
  }

  function openDeleteModal(user: AdminUserRow) {
    setDeleteReason("");
    setDeleteConfirmAdminChecked(false);
    setDeleteConfirmAdminUsername("");
    setDeleteConfirmUser(user);
  }

  async function handleConfirmLock(user: AdminUserRow) {
    const isAdminTarget = user.role === "ADMIN";
    const parsedAmount = Math.floor(Number(lockModalDays));
    const maxByUnit =
      lockModalUnit === "MINUTES"
        ? 5256000
        : lockModalUnit === "HOURS"
        ? 87600
        : 3650;

    if (
      lockModalMode === "DURATION" &&
      (!Number.isFinite(parsedAmount) || parsedAmount < 1 || parsedAmount > maxByUnit)
    ) {
      showToast(
        `Vui lòng nhập thời lượng khóa hợp lệ (từ 1 đến ${maxByUnit.toLocaleString("vi-VN")}).`,
        "err"
      );
      return;
    }

    let parsedUntilIso: string | null = null;
    if (lockModalMode === "UNTIL") {
      parsedUntilIso = parseVietnamDateTimeLocalToIso(lockModalUntil);
      if (!parsedUntilIso || new Date(parsedUntilIso).getTime() <= getCurrentTimeMs() + 30_000) {
        showToast("Vui lòng chọn thời điểm mở khóa hợp lệ ở tương lai.", "err");
        return;
      }
    }

    const cleanReason = lockModalReason.trim();
    if (isAdminTarget) {
      if (
        !lockConfirmAdminChecked ||
        lockConfirmAdminUsername.trim().toUpperCase() !== user.username.trim().toUpperCase() ||
        cleanReason.length < 5
      ) {
        showToast(
          `Vui lòng xác nhận rõ, nhập đúng mã "${user.username}" và lý do (tối thiểu 5 ký tự) trước khi khóa tài khoản Admin.`,
          "err"
        );
        return;
      }
    }

    setLockModalUser(null);
    await runUserAction(user.id, async () => {
      const lockPayload: Record<string, unknown> = {
        status: "LOCKED",
        lockReason: cleanReason || undefined,
      };
      if (lockModalMode === "PERMANENT") {
        lockPayload.lockPermanent = true;
      } else if (lockModalMode === "UNTIL" && parsedUntilIso) {
        lockPayload.lockedUntil = parsedUntilIso;
      } else if (lockModalUnit === "MINUTES") {
        lockPayload.lockDurationMinutes = parsedAmount;
      } else if (lockModalUnit === "HOURS") {
        lockPayload.lockDurationHours = parsedAmount;
      } else {
        lockPayload.lockDurationDays = parsedAmount;
      }
      if (isAdminTarget) {
        lockPayload.confirmSensitiveAdminAction = true;
        lockPayload.confirmTargetUsername = lockConfirmAdminUsername.trim();
        lockPayload.confirmReason = cleanReason;
      }

      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lockPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể khóa tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const unitLabel =
        lockModalUnit === "MINUTES"
          ? "phút"
          : lockModalUnit === "HOURS"
          ? "giờ"
          : "ngày";
      const okMsg =
        lockModalMode === "PERMANENT"
          ? `Đã khóa vĩnh viễn tài khoản ${user.username} và đăng xuất phiên hiện tại ngay lập tức.`
          : lockModalMode === "UNTIL" && parsedUntilIso
          ? `Đã khóa tài khoản ${user.username} đến ${new Date(parsedUntilIso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} và đăng xuất phiên hiện tại ngay lập tức.`
          : `Đã khóa tài khoản ${user.username} trong ${parsedAmount} ${unitLabel} và đăng xuất phiên hiện tại ngay lập tức.`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      await refreshUsers();
    });
  }

  async function handleConfirmUnlock(user: AdminUserRow) {
    const isEarly = Boolean(
      user.lockedUntil && new Date(user.lockedUntil).getTime() > getCurrentTimeMs()
    );
    setUnlockConfirmUser(null);
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể mở khóa tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const okMsg = isEarly
        ? `Đã mở khóa sớm tài khoản ${user.username} (giữ nguyên toàn bộ lớp, điểm và lượt làm bài).`
        : `Đã mở khóa tài khoản ${user.username} (giữ nguyên toàn bộ lớp, điểm và lượt làm bài).`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      await refreshUsers();
    });
  }

  function handleToggleLock(user: AdminUserRow) {
    if (user.status !== "LOCKED") {
      openLockModal(user);
      return;
    }
    openUnlockConfirmModal(user);
  }

  function openPremiumModal(user: AdminUserRow) {
    setPremiumModalUser(user);
    setPremiumModalMode("DAYS");
    setPremiumModalDays("30");
  }

  async function handleConfirmPremium(user: AdminUserRow) {
    const parsedDays = Math.floor(Number(premiumModalDays));
    if (
      premiumModalMode === "DAYS" &&
      (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 3650)
    ) {
      showToast("Vui lòng nhập số ngày Premium từ 1 đến 3650.", "err");
      return;
    }
    setPremiumModalUser(null);
    await runUserAction(user.id, async () => {
      const payload =
        premiumModalMode === "REVOKE"
          ? { isPremium: false }
          : {
              isPremium: true,
              premiumDurationDays:
                premiumModalMode === "DAYS" ? parsedDays : null,
            };
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể cập nhật gói Premium.", "err");
        return;
      }
      const bonusAmount =
        data.premiumBonusGranted && Number(data.premiumBonusCoinsAwarded) > 0
          ? Number(data.premiumBonusCoinsAwarded).toLocaleString("vi-VN")
          : "";
      const msg =
        premiumModalMode === "REVOKE"
          ? `Đã chuyển ${user.username} về tài khoản Thường.`
          : premiumModalMode === "DAYS"
          ? `Đã tặng Premium ${parsedDays} ngày cho ${user.username} (gói theo ngày không kèm Xu).`
          : `Đã tặng Premium vĩnh viễn cho ${user.username}${
              bonusAmount ? ` (+${bonusAmount} Xu Chăm)` : ""
            }!`;
      setBanner({ type: "ok", text: msg });
      showToast(msg, "ok");
      await refreshUsers();
    });
  }

  async function handleRestoreUser(user: AdminUserRow) {
    const origLabel = user.deletedOriginalUsername || user.username;
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Không thể khôi phục tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const msg = data.message || `Đã khôi phục tài khoản ${origLabel}.`;
      setBanner({ type: "ok", text: msg });
      showToast(msg, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    });
  }

  async function handleToggleTestAccount(user: AdminUserRow) {
    await runUserAction(user.id, async () => {
      const nextVal = !user.isTestAccount;
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isTestAccount: nextVal }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể đổi trạng thái tài khoản test.";
        showToast(msg, "err");
        return;
      }
      showToast(
        nextVal
          ? `Đã ẩn ${user.username} khỏi danh sách lớp, tổng kết và Bảng Phong Thần.`
          : `Đã hiện lại ${user.username} trong lớp và Bảng Phong Thần.`,
        "ok"
      );
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    });
  }

  async function handleGiftCoins(user: AdminUserRow) {
    const parsedAmount = Math.floor(Number(giftCoinsAmount));
    if (!Number.isFinite(parsedAmount) || parsedAmount < 1 || parsedAmount > 100000) {
      showToast("Vui lòng nhập số Xu tặng từ 1 đến 100.000 Xu.", "err");
      return;
    }
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          giftCoinsAmount: parsedAmount,
          giftCoinsNote: giftCoinsNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không thể tặng Xu cho tài khoản này.", "err");
        return;
      }
      showToast(
        data.message ||
          `Đã tặng +${parsedAmount.toLocaleString("vi-VN")} Xu Chăm cho ${user.username}!`,
        "ok"
      );
      setGiftCoinsUser(null);
      setGiftCoinsNote("");
      await refreshUsers();
    });
  }

  function openEditUserModal(user: AdminUserRow) {
    setEditUser(user);
    setEditFullName(user.fullName || "");
    setEditUsername(user.username || "");
    setEditEmail(user.email || "");
    setEditPhone(user.phone || "");
    setEditMajor(normalizeAdminMajorInput(user.major) || "");
    setEditRole(user.role);
    setEditStatus(user.status);
    setEditIsPremium(Boolean(user.isPremium));
    setEditPremiumMode("KEEP");
    setEditPremiumDays("30");
    setEditLockMode("KEEP");
    setEditLockDays("3");
    setEditLockReason(user.lockReason || "");
    setEditPreviewBaseMs(getCurrentTimeMs());
    setEditConfirmUnlockChecked(false);
    setEditConfirmAdminChecked(false);
    setEditConfirmAdminUsername("");
    setEditConfirmAdminReason("");
    setEditIsTestAccount(Boolean(user.isTestAccount));
    setEditClassIds(user.enrollments.map((e) => e.class.id));
    setEditCustomPassword("");
    setEditShowPassword(false);
    setEditError("");
  }

  function toggleEditClass(classId: string) {
    setEditClassIds((prev) =>
      prev.includes(classId)
        ? prev.filter((id) => id !== classId)
        : [...prev, classId]
    );
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;

    const cleanFullName = editFullName.trim();
    const cleanUsername = editUsername.trim();
    const cleanPassword = editCustomPassword.trim();

    if (cleanFullName.length < 2) {
      setEditError("Họ và tên phải có ít nhất 2 ký tự.");
      return;
    }
    if (cleanUsername.length < 2) {
      setEditError("MSV / Tên đăng nhập phải có ít nhất 2 ký tự.");
      return;
    }
    if (cleanPassword && cleanPassword.length < 8) {
      setEditError(
        "Mật khẩu mới phải có ít nhất 8 ký tự, gồm chữ hoa, chữ thường và chữ số."
      );
      return;
    }

    const isUnlockingFromEdit =
      editUser.status === "LOCKED" && editStatus === "ACTIVE";
    if (isUnlockingFromEdit && !editConfirmUnlockChecked) {
      setEditError(
        "Tài khoản đang bị khóa. Vui lòng tích xác nhận mở khóa trước khi lưu để tránh mở nhầm."
      );
      return;
    }

    const requiresSensitiveEditAdminConfirm =
      editUser.role === "ADMIN" &&
      editUser.id !== props.currentAdminId &&
      (editStatus === "LOCKED" || editRole !== "ADMIN");

    const effectiveAdminConfirmReason = (
      editConfirmAdminReason.trim() || editLockReason.trim()
    ).trim();

    if (requiresSensitiveEditAdminConfirm) {
      if (
        !editConfirmAdminChecked ||
        editConfirmAdminUsername.trim().toUpperCase() !==
          editUser.username.trim().toUpperCase() ||
        effectiveAdminConfirmReason.length < 5
      ) {
        setEditError(
          `Đây là tài khoản ${
            editUser.isPrimaryAdmin ? "Admin chính" : "Quản trị viên"
          }. Vui lòng tích xác nhận, nhập đúng mã "${
            editUser.username
          }" và ghi lý do (tối thiểu 5 ký tự) trước khi khóa hoặc đổi vai trò.`
        );
        return;
      }
    }

    setEditError("");
    setEditSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${editUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: cleanFullName,
          username: cleanUsername,
          email: editEmail.trim() || null,
          phone: editPhone.trim() || null,
          major: editMajor.trim() || null,
          role: editRole,
          status: editStatus,
          isPremium: editIsPremium,
          ...(editIsPremium && editPremiumMode !== "KEEP"
            ? {
                premiumDurationDays:
                  editPremiumMode === "DAYS"
                    ? Math.max(1, Math.min(3650, Math.floor(Number(editPremiumDays) || 30)))
                    : null,
              }
            : {}),
          ...(editStatus === "LOCKED" && editLockMode !== "KEEP"
            ? editLockMode === "PERMANENT"
              ? { lockPermanent: true }
              : editLockMode === "MINUTES"
              ? {
                  lockDurationMinutes: Math.max(
                    1,
                    Math.min(5256000, Math.floor(Number(editLockDays) || 3))
                  ),
                }
              : editLockMode === "HOURS"
              ? {
                  lockDurationHours: Math.max(
                    1,
                    Math.min(87600, Math.floor(Number(editLockDays) || 24))
                  ),
                }
              : {
                  lockDurationDays: Math.max(
                    1,
                    Math.min(3650, Math.floor(Number(editLockDays) || 3))
                  ),
                }
            : {}),
          ...(editStatus === "LOCKED" && editLockReason.trim()
            ? { lockReason: editLockReason.trim() }
            : {}),
          ...(requiresSensitiveEditAdminConfirm
            ? {
                confirmSensitiveAdminAction: true,
                confirmTargetUsername: editConfirmAdminUsername.trim(),
                confirmReason: effectiveAdminConfirmReason,
              }
            : {}),
          isTestAccount: editRole === "STUDENT" ? editIsTestAccount : false,
          ...(editRole === "STUDENT" ? { classIds: editClassIds } : {}),
          ...(cleanPassword ? { customPassword: cleanPassword } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Không thể cập nhật thông tin tài khoản.";
        setEditError(msg);
        showToast(msg, "err");
        return;
      }

      const updatedUser: AdminUserRow | undefined = data.user;
      if (updatedUser) {
        setUsers((prev) =>
          prev.map((row) => (row.id === updatedUser.id ? updatedUser : row))
        );
        setPendingUsers((prev) =>
          updatedUser.status === "PENDING"
            ? prev.map((row) => (row.id === updatedUser.id ? updatedUser : row))
            : prev.filter((row) => row.id !== updatedUser.id)
        );
        if (cleanPassword) {
          setResetRequests((prev) =>
            prev.map((item) => {
              const isMatch =
                item.userId === updatedUser.id ||
                item.username.toUpperCase() ===
                  updatedUser.username.toUpperCase();
              if (isMatch && (item.requestStatus ?? "PENDING") === "PENDING") {
                return { ...item, requestStatus: "COMPLETED" };
              }
              return item;
            })
          );
        }
      }

      const bonusNote =
        data.premiumBonusGranted && data.premiumBonusCoinsAwarded
          ? ` (+${Number(data.premiumBonusCoinsAwarded).toLocaleString("vi-VN")} Xu Premium)`
          : "";
      const successMsg = `Đã cập nhật tài khoản ${
        updatedUser?.fullName || cleanFullName
      } (${updatedUser?.username || cleanUsername})${bonusNote}.`;
      setBanner({ type: "ok", text: successMsg });
      showToast(successMsg, "ok");
      setEditUser(null);
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    } catch {
      setEditError("Lỗi kết nối khi lưu thông tin tài khoản.");
      showToast("Lỗi kết nối khi lưu thông tin tài khoản.", "err");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleResetPassword(
    user: AdminUserRow,
    requestId?: string | null
  ) {
    setResetConfirmUser(null);
    setResetConfirmRequestId(null);
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resetToDefaultPassword: true,
          ...(requestId ? { resetRequestId: requestId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể đặt lại mật khẩu.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      setResetRequests((prev) =>
        prev.map((item) => {
          const isMatch =
            (requestId && item.id === requestId) ||
            item.userId === user.id ||
            item.username.toUpperCase() === user.username.toUpperCase();
          if (isMatch && (item.requestStatus ?? "PENDING") === "PENDING") {
            return { ...item, requestStatus: "COMPLETED" };
          }
          return item;
        })
      );
      const emailNote = data.emailSent
        ? ` Đã tự động gửi mật khẩu mới tới Gmail ${data.emailTargetMasked || "đã lưu"}.`
        : data.emailStatus === "QUOTA_EXCEEDED"
        ? ` Cảnh báo: Gmail tạm chạm giới hạn gửi trong ngày nên CHƯA gửi được tới ${data.emailTargetMasked || "Gmail đã lưu"} — vui lòng gửi tay hoặc gửi lại sau.`
        : data.emailStatus === "RATE_LIMITED"
        ? ` Cảnh báo: Vừa gửi email mật khẩu tới ${data.emailTargetMasked || "Gmail đã lưu"} nên hệ thống tạm bỏ qua gửi lặp — vui lòng gửi tay nếu cần ngay.`
        : data.emailTargetMasked
        ? ` Cảnh báo: Gửi tự động tới Gmail ${data.emailTargetMasked} chưa thành công, vui lòng gửi tay cho người dùng.`
        : " Tài khoản chưa lưu Gmail trong hồ sơ nên hệ thống chưa gửi email tự động — vui lòng nhắn trực tiếp cho người dùng.";
      setBanner({
        type: "ok",
        text: `Hoàn thành đặt lại mật khẩu mới cho ${user.username} (${user.fullName}): ${data.resetPassword} — người dùng đăng nhập vào thẳng web bằng mật khẩu này (không bắt buộc đổi mật khẩu).${emailNote}`,
      });
      showToast(
        data.emailSent
          ? `Mật khẩu mới của ${user.username}: ${data.resetPassword} (đã gửi Gmail)`
          : `Mật khẩu mới của ${user.username}: ${data.resetPassword}`,
        "ok"
      );
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    });
  }

  function openCancelResetModal(reqLog: PasswordResetRequestLog) {
    setCancelResetConfirm(reqLog);
    const enrolled = reqLog.matchedUser?.enrollments ?? [];
    setCancelResetClassIds(enrolled.map((e) => e.class.id));
  }

  async function handleCancelResetRequest(
    reqLog: PasswordResetRequestLog,
    selectedClassIds?: string[]
  ) {
    if (cancellingResetId || (reqLog.requestStatus ?? "PENDING") !== "PENDING") {
      return;
    }
    setCancellingResetId(reqLog.id);
    setCancelResetConfirm(null);
    try {
      const res = await fetch(
        `/api/admin/password-reset-requests/${encodeURIComponent(reqLog.id)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(selectedClassIds && selectedClassIds.length > 0
              ? { classIds: selectedClassIds }
              : {}),
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error || "Không thể hủy yêu cầu quên mật khẩu.";
        showToast(msg, "err");
        return;
      }
      setResetRequests((prev) =>
        prev.map((item) =>
          item.id === reqLog.id
            ? {
                ...item,
                requestStatus: "CANCELLED",
                detail: `${item.detail} [Admin hủy yêu cầu]`,
              }
            : item
        )
      );
      showToast(
        data?.message ||
          "Đã hủy yêu cầu (không cấp mật khẩu mới và không gửi Gmail).",
        "ok"
      );
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    } catch {
      showToast("Lỗi kết nối khi hủy yêu cầu quên mật khẩu.", "err");
    } finally {
      setCancellingResetId(null);
    }
  }

  async function handleDeleteUser(user: AdminUserRow) {
    const reasonText = deleteReason.trim();
    const isAdminTarget = user.role === "ADMIN";
    if (isAdminTarget) {
      if (
        !deleteConfirmAdminChecked ||
        deleteConfirmAdminUsername.trim().toUpperCase() !==
          user.username.trim().toUpperCase() ||
        reasonText.length < 5
      ) {
        showToast(
          `Vui lòng tích xác nhận, nhập đúng mã "${user.username}" và lý do (tối thiểu 5 ký tự) trước khi xóa tài khoản Admin.`,
          "err"
        );
        return;
      }
    }
    setDeleteConfirmUser(null);
    setDeleteReason("");
    setDeleteConfirmAdminChecked(false);
    setDeleteConfirmAdminUsername("");
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reasonText || undefined,
          ...(isAdminTarget
            ? {
                confirmSensitiveAdminAction: true,
                confirmTargetUsername: deleteConfirmAdminUsername.trim(),
                confirmReason: reasonText,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể chuyển tài khoản vào thùng rác.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      // Gỡ ngay khỏi danh sách hiện tại trên màn hình để Admin thấy phản hồi tức thì
      setUsers((prev) => prev.filter((row) => row.id !== user.id));
      setPendingUsers((prev) => prev.filter((row) => row.id !== user.id));
      setTrashCount((prev) => prev + 1);
      const okMsg =
        data.message || `Đã chuyển tài khoản ${user.username} vào thùng rác 30 ngày.`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    });
  }

  async function handleBatchPending(action: "APPROVE" | "REJECT", ids: string[], reason?: string) {
    if (ids.length === 0 || batchPendingBusy) return;
    setBatchPendingBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/teacher/students/batch-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, studentIds: ids, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể xử lý hàng loạt.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      setSelectedPendingIds([]);
      setBatchRejectModal(null);
      setBanner({ type: "ok", text: data.message });
      showToast(data.message, "ok");
      dispatchNotificationSummary(data?.bellSummary);
      await refreshUsers();
    } catch {
      const msg = "Lỗi kết nối máy chủ khi xử lý hàng loạt.";
      setBanner({ type: "err", text: msg });
      showToast(msg, "err");
    } finally {
      setBatchPendingBusy(false);
    }
  }

  function escapeCsvCell(raw: string): string {
    const safe = String(sanitizeExcelCell(raw ?? ""));
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function downloadImportedAccountsCsv() {
    if (!importResult?.createdAccounts.length) return;
    const lines = [
      "\uFEFFHọ tên,MSV,Gmail,Ngành học,Mật khẩu tạm (bắt buộc đổi),Lớp,Vai trò,Trạng thái gửi Gmail",
      ...importResult.createdAccounts.map((a) =>
        [
          escapeCsvCell(a.fullName),
          escapeCsvCell(a.username),
          escapeCsvCell(a.email || ""),
          escapeCsvCell(a.major || ""),
          escapeCsvCell(a.defaultPassword),
          escapeCsvCell(a.classCode),
          escapeCsvCell(ROLE_LABEL[a.role]),
          escapeCsvCell(
            !a.email
              ? "Chưa có Gmail"
              : a.emailSent
              ? "Đã gửi Gmail"
              : `Chưa gửi (${a.emailStatus || "LỖI"})`
          ),
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `danh-sach-tai-khoan-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const displayedTotalCount = totalCount;
  const displayedTotalPages = Math.max(1, totalPages);
  const safeUserPage = Math.min(Math.max(1, currentPage), displayedTotalPages);
  const isSearchPending = search.trim() !== committedQuery;
  const isSearchBusy = isFiltering || isSearchPending;
  const activeFilterCount = [
    search.trim(),
    roleFilter,
    statusFilter,
    majorFilter,
    classFilter,
    tierFilter,
    onlineFilter,
  ].filter(Boolean).length;

  const baseMajorOptions =
    props.majorOptions && props.majorOptions.length > 0
      ? props.majorOptions
      : Array.from(FBU_MAJOR_OPTIONS);
  const majorSelectOptions = [
    { value: "", label: "Tất cả ngành" },
    ...baseMajorOptions.map((m) => ({ value: m, label: m })),
    ...(majorFilter &&
    majorFilter !== ADMIN_USERS_NO_MAJOR_FILTER &&
    !baseMajorOptions.some((m) => m.toLowerCase() === majorFilter.toLowerCase())
      ? [{ value: majorFilter, label: majorFilter }]
      : []),
    { value: ADMIN_USERS_NO_MAJOR_FILTER, label: "Chưa có ngành" },
  ];

  function getAccountAnomalyReason(
    u: Pick<AdminUserRow, "fullName" | "username">
  ): string | null {
    const name = u.fullName.trim();
    const digits = name.replace(/\D/g, "");
    const stripped = name.replace(/[\s+().-]/g, "");
    if (
      name.includes("@") ||
      (digits.length >= 8 && stripped.length > 0 && digits.length === stripped.length)
    ) {
      return "Họ tên đang chứa email hoặc số điện thoại (cần rà soát)";
    }
    if (/^FBU[A-Z0-9]{4,}$/.test(u.username.trim().toUpperCase())) {
      return "Mã đăng nhập dạng FBU... (tài khoản nghi vấn — cần rà soát)";
    }
    return null;
  }

  function renderAnomalyBadge(u: AdminUserRow, compact = false) {
    const reason = getAccountAnomalyReason(u);
    if (!reason) return null;
    const tooltip = masked
      ? "Tài khoản có dấu hiệu bất thường (cần rà soát)"
      : reason;
    return (
      <span
        title={tooltip}
        aria-label={tooltip}
        className={`inline-flex shrink-0 items-center gap-0.5 rounded-md border border-amber-300 bg-amber-50 font-semibold leading-none text-amber-800 ${
          compact ? "px-1 py-0.5 text-[9px]" : "px-1.5 py-0.5 text-[10px]"
        }`}
      >
        <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
        <span>Nghi vấn</span>
      </span>
    );
  }

  function toggleUserActionMenu(userId: string, triggerEl: HTMLButtonElement) {
    setOpenActionMenu((prev) => {
      if (prev?.userId === userId) return null;
      const rect = triggerEl.getBoundingClientRect();
      const menuWidth = 224;
      const estimatedHeight = 260;
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const spaceBelow = viewportH - rect.bottom;
      const placement: "bottom" | "top" =
        spaceBelow < estimatedHeight && rect.top > estimatedHeight
          ? "top"
          : "bottom";
      const left = Math.max(
        12,
        Math.min(rect.right - menuWidth, viewportW - menuWidth - 12)
      );
      const top =
        placement === "bottom"
          ? Math.min(rect.bottom + 6, viewportH - 12)
          : Math.max(12, rect.top - 6);
      return { userId, top, left, placement };
    });
  }

  function renderUserActions(u: AdminUserRow, compactMobile = false) {
    const isBusy = busyUserId === u.id;
    const isMenuOpen = openActionMenu?.userId === u.id;
    const primaryBtnCls = compactMobile
      ? "inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50"
      : "inline-flex h-7 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap shrink-0 transition active:scale-[0.97] disabled:opacity-50";
    const menuTriggerCls = compactMobile
      ? "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition active:scale-[0.97] disabled:opacity-50"
      : "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition active:scale-[0.97] disabled:opacity-50";

    return (
      <div
        className={
          compactMobile
            ? "flex w-full items-center gap-2"
            : "inline-flex items-center justify-center gap-1"
        }
      >
        {u.deletedAt ? (
          <button
            type="button"
            data-testid="restore-trashed-user-btn"
            disabled={isBusy}
            onClick={() => {
              setOpenActionMenu(null);
              void handleRestoreUser(u);
            }}
            className={`${primaryBtnCls} bg-emerald-600 text-white hover:bg-emerald-700`}
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
            <span>{isBusy ? "Đang xử lý..." : "Khôi phục"}</span>
          </button>
        ) : u.status === "PENDING" ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setOpenActionMenu(null);
              void handleApproveUser(u);
            }}
            className={`${primaryBtnCls} bg-emerald-600 text-white hover:bg-emerald-700`}
          >
            <Check className="h-3 w-3 shrink-0" />
            <span>{isBusy ? "Xử lý..." : "Duyệt"}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setOpenActionMenu(null);
              openEditUserModal(u);
            }}
            title="Sửa thông tin tài khoản (họ tên, MSV, Gmail, SĐT, ngành, lớp, vai trò...)"
            className={`${primaryBtnCls} border border-blue-200 bg-blue-50/80 text-blue-700 hover:bg-blue-100`}
          >
            <Pencil className="h-3 w-3 shrink-0" />
            <span>Sửa</span>
          </button>
        )}

        {!u.deletedAt && (
          <button
            type="button"
            data-user-action-trigger="true"
            data-testid="user-action-menu-trigger"
            disabled={isBusy}
            aria-label={`Thao tác khác cho ${u.fullName}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            title="Thao tác khác"
            onClick={(e) => toggleUserActionMenu(u.id, e.currentTarget)}
            className={`${menuTriggerCls} ${
              isMenuOpen
                ? "border-blue-300 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <MoreHorizontal className="h-3.5 w-3.5 shrink-0" />
          </button>
        )}
      </div>
    );
  }

  function renderRoleBadge(u: AdminUserRow) {
    const isSelfAdmin = u.id === props.currentAdminId;
    const roleTone =
      u.role === "ADMIN"
        ? u.isPrimaryAdmin
          ? "border-amber-300 bg-amber-50 text-amber-900"
          : "border-indigo-200/80 bg-indigo-50 text-indigo-700"
        : u.role === "TEACHER"
        ? "border-blue-200/80 bg-blue-50 text-blue-700"
        : "border-slate-200/80 bg-slate-100 text-slate-700";
    return (
      <div className="flex flex-col items-center gap-0.5">
        <span
          title={
            u.isPrimaryAdmin
              ? "Tài khoản Admin chính được bảo vệ đặc biệt"
              : undefined
          }
          className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${roleTone}`}
        >
          {u.isPrimaryAdmin && <ShieldCheck className="h-2.5 w-2.5 shrink-0" />}
          <span>{u.isPrimaryAdmin ? "Admin chính" : ROLE_LABEL[u.role]}</span>
        </span>
        {isSelfAdmin && (
          <span className="text-[9px] font-semibold leading-none text-blue-700 whitespace-nowrap">
            Đang đăng nhập
          </span>
        )}
      </div>
    );
  }

  function renderTierBadge(u: AdminUserRow) {
    if (u.isPremium) {
      const expLabel = u.premiumExpiresAt
        ? new Date(u.premiumExpiresAt).toLocaleDateString("vi-VN", {
            day: "2-digit",
            month: "2-digit",
            timeZone: "Asia/Ho_Chi_Minh",
          })
        : null;
      return (
        <div className="flex flex-col items-center gap-0.5">
          <span
            title={
              expLabel
                ? `Premium đến ${new Date(u.premiumExpiresAt!).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
                : "Premium vĩnh viễn"
            }
            className="inline-flex items-center gap-0.5 rounded-md border border-amber-200/80 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-800 whitespace-nowrap"
          >
            <Crown className="h-2.5 w-2.5 shrink-0" />
            <span>Premium</span>
          </span>
          <span className="text-[9px] font-medium leading-none text-amber-700 whitespace-nowrap">
            {expLabel ? `HSD ${expLabel}` : "Vĩnh viễn"}
          </span>
        </div>
      );
    }
    return (
      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium leading-none text-slate-600 whitespace-nowrap">
        Free
      </span>
    );
  }

  function renderStatusBadge(u: AdminUserRow) {
    if (u.deletedAt) {
      const daysLeft = u.trashDaysRemaining ?? 0;
      const purgeTitle = [
        `Ngày xóa: ${new Date(u.deletedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
        u.purgeAt
          ? `Tự xóa vĩnh viễn: ${new Date(u.purgeAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
          : null,
        u.deletedByName ? `Admin xóa: ${u.deletedByName}` : null,
        u.deletedReason ? `Lý do: ${u.deletedReason}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return (
        <div className="flex flex-col items-center gap-0.5">
          <span
            title={purgeTitle}
            className="inline-flex whitespace-nowrap items-center justify-center rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-semibold text-rose-800"
          >
            Thùng rác
          </span>
          <span
            title={purgeTitle}
            className="text-[9px] font-medium leading-none text-rose-700 whitespace-nowrap"
          >
            Còn {daysLeft} ngày
          </span>
        </div>
      );
    }
    if (u.status === "ACTIVE") {
      return (
        <span className="inline-flex whitespace-nowrap items-center justify-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          Hoạt động
        </span>
      );
    }
    if (u.status === "PENDING") {
      return (
        <span className="inline-flex whitespace-nowrap items-center justify-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
          Chờ duyệt
        </span>
      );
    }
    const lockUntilShort = u.lockedUntil
      ? new Date(u.lockedUntil).toLocaleString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone: "Asia/Ho_Chi_Minh",
        })
      : null;
    const lockTitle = [
      u.lockedAt
        ? `Bắt đầu khóa: ${new Date(u.lockedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
        : null,
      u.lockedUntil
        ? `Hết hạn khóa: ${new Date(u.lockedUntil).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
        : "Khóa vĩnh viễn",
      u.lockedByName ? `Admin khóa: ${u.lockedByName}` : null,
      u.lockReason ? `Lý do: ${u.lockReason}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <div className="flex flex-col items-center gap-0.5">
        <span
          title={lockTitle || undefined}
          className="inline-flex whitespace-nowrap items-center justify-center rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-800"
        >
          Đã khóa
        </span>
        <span
          title={lockTitle || undefined}
          className="text-[9px] font-medium leading-none text-red-700 whitespace-nowrap"
        >
          {u.isLockExpired
            ? "Đang tự mở"
            : lockUntilShort
            ? `Đến ${lockUntilShort}`
            : "Vĩnh viễn"}
        </span>
      </div>
    );
  }

  const pendingResetCount = resetRequests.filter(
    (r) => (r.requestStatus ?? "PENDING") === "PENDING"
  ).length;

  return (
    <PageFadeIn className="space-y-6 min-w-0 overflow-x-hidden">
      {resetRequests.length > 0 && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-blue-950">
              <KeyRound className="h-4 w-4 text-blue-700 shrink-0" />
              <h2 className="text-sm font-bold">
                Yêu cầu quên mật khẩu gần đây ({resetRequests.length})
              </h2>
              {pendingResetCount > 0 && (
                <span className="rounded-full bg-blue-700 px-2 py-0.5 text-[11px] font-bold text-white">
                  {pendingResetCount} chờ xử lý
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {resetPanelOpen && (
                <span className="hidden sm:inline text-xs text-blue-800">
                  Các yêu cầu chưa tự gửi được qua Gmail — kiểm tra để Đặt lại mật khẩu hoặc Hủy yêu cầu.
                </span>
              )}
              <button
                type="button"
                data-testid="reset-panel-toggle"
                onClick={toggleResetPanel}
                aria-expanded={resetPanelOpen}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 transition hover:bg-blue-100"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-300 ease-out ${
                    resetPanelOpen ? "rotate-180" : "rotate-0"
                  }`}
                />
                <span>{resetPanelOpen ? "Thu gọn" : "Mở rộng"}</span>
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {resetPanelOpen && (
              <motion.div
                key="reset-panel-body"
                data-testid="reset-panel-body"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{
                  height: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                  opacity: { duration: 0.2 },
                }}
                className="overflow-hidden will-change-[height,opacity]"
              >
                <div className="pt-3">
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                    {resetRequests.map((reqLog) => {
                      const matchedUser =
                        reqLog.matchedUser ||
                        (reqLog.userId
                          ? users.find((u) => u.id === reqLog.userId)
                          : users.find(
                              (u) =>
                                u.username.toUpperCase() ===
                                reqLog.username.toUpperCase()
                            ));
                      const reqStatus = reqLog.requestStatus ?? "PENDING";
                      const isCancelled = reqStatus === "CANCELLED";

                      return (
                        <motion.div
                          key={reqLog.id}
                          layout="position"
                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                          className={`flex flex-col gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${
                            isCancelled
                              ? "border-slate-200 bg-slate-50/80"
                              : "border-blue-200 bg-white"
                          }`}
                        >
                          <div className={`min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed ${isCancelled ? "opacity-85" : ""}`}>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:inline">
                              <span
                                className={`font-mono font-bold ${
                                  isCancelled
                                    ? "text-slate-600 line-through decoration-slate-400"
                                    : "text-slate-900"
                                }`}
                              >
                                {masked ? maskStudentCode(reqLog.username) : reqLog.username}
                              </span>
                              <span className="hidden text-slate-300 sm:inline sm:mx-1.5">|</span>
                              <span className="text-[11px] text-slate-400 sm:hidden">
                                {new Date(reqLog.createdAt).toLocaleString("vi-VN", {
                                  timeZone: "Asia/Ho_Chi_Minh",
                                })}
                              </span>
                            </div>
                            <span
                              className={`block mt-1 sm:mt-0 sm:inline ${
                                isCancelled ? "text-slate-600" : "text-slate-700"
                              }`}
                            >
                              {masked ? maskPiiInText(reqLog.detail) : reqLog.detail}
                            </span>
                            <span className="hidden ml-2 text-slate-400 sm:inline">
                              (
                              {new Date(reqLog.createdAt).toLocaleString("vi-VN", {
                                timeZone: "Asia/Ho_Chi_Minh",
                              })}
                              )
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 sm:justify-end">
                            {reqStatus === "COMPLETED" ? (
                              <motion.span
                                data-testid="reset-request-status-completed"
                                initial={{ opacity: 0, scale: 0.88 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ duration: 0.24 }}
                                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700"
                              >
                                <motion.span
                                  initial={{ scale: 0.4, rotate: -14 }}
                                  animate={{
                                    scale: [0.4, 1.22, 0.94, 1],
                                    rotate: 0,
                                  }}
                                  transition={{ duration: 0.45, ease: "easeOut" }}
                                  className="inline-flex"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                </motion.span>
                                <span>Hoàn thành</span>
                              </motion.span>
                            ) : isCancelled ? (
                              <motion.span
                                data-testid="reset-request-status-cancelled"
                                initial={{ opacity: 0, scale: 0.88 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ duration: 0.25 }}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>Đã hủy</span>
                              </motion.span>
                            ) : (
                              <>
                                {matchedUser && (
                                  <button
                                    type="button"
                                    disabled={
                                      busyUserId === matchedUser.id ||
                                      cancellingResetId === reqLog.id
                                    }
                                    onClick={() => {
                                      setResetConfirmRequestId(reqLog.id);
                                      setResetConfirmUser(matchedUser);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-blue-800 active:scale-[0.97] disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Đặt lại mật khẩu</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={cancellingResetId === reqLog.id}
                                  onClick={() => openCancelResetModal(reqLog)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.97] disabled:opacity-50"
                                >
                                  <Ban className="h-3 w-3" />
                                  <span>
                                    {cancellingResetId === reqLog.id
                                      ? "Đang hủy..."
                                      : "Hủy yêu cầu"}
                                  </span>
                                </button>
                              </>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {pendingUsers.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-950">
              <Clock className="h-5 w-5 text-amber-700 shrink-0" />
              <h2 className="text-base font-bold">
                Yêu cầu đăng ký đang chờ duyệt ({pendingUsers.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pendingPanelOpen && selectedPendingIds.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={batchPendingBusy}
                    onClick={() =>
                      void handleBatchPending("APPROVE", selectedPendingIds)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Duyệt ({selectedPendingIds.length})</span>
                  </button>
                  <button
                    type="button"
                    disabled={batchPendingBusy}
                    onClick={() =>
                      setBatchRejectModal({
                        ids: selectedPendingIds,
                        reason: "",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Từ chối ({selectedPendingIds.length})</span>
                  </button>
                </>
              )}
              {pendingPanelOpen && (
                <span className="hidden sm:inline text-xs text-amber-800">
                  Sinh viên chỉ đăng nhập và làm bài được sau khi bấm Duyệt.
                </span>
              )}
              <button
                type="button"
                data-testid="pending-panel-toggle"
                onClick={togglePendingPanel}
                aria-expanded={pendingPanelOpen}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-300 ease-out ${
                    pendingPanelOpen ? "rotate-180" : "rotate-0"
                  }`}
                />
                <span>{pendingPanelOpen ? "Thu gọn" : "Mở rộng"}</span>
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {pendingPanelOpen && (
              <motion.div
                key="pending-panel-body"
                data-testid="pending-panel-body"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{
                  height: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                  opacity: { duration: 0.2 },
                }}
                className="overflow-hidden will-change-[height,opacity]"
              >
                <div className="pt-3">
                  <div className="hidden md:block overflow-x-auto rounded-xl border border-amber-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-amber-100 bg-amber-50/70 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 w-8">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả chờ duyệt"
                      checked={
                        pendingUsers.length > 0 &&
                        pendingUsers.every((p) =>
                          selectedPendingIds.includes(p.id)
                        )
                      }
                      onChange={(e) =>
                        setSelectedPendingIds(
                          e.target.checked ? pendingUsers.map((p) => p.id) : []
                        )
                      }
                      className="h-4 w-4 accent-amber-600"
                    />
                  </th>
                  <th className="px-4 py-2.5 whitespace-nowrap">STT</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">MSV</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Họ tên</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">SĐT Zalo</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Lớp đăng ký</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Thời gian đăng ký</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Phê duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingUsers.map((pu, idx) => (
                  <StaggerRow
                    key={pu.id}
                    index={idx}
                    data-user-username={pu.username.toUpperCase()}
                    className={`transition-colors duration-150 hover:bg-amber-50/50 ${
                      highlightUsername &&
                      pu.username.toUpperCase() === highlightUsername
                        ? "fbu-notif-highlight bg-blue-50/70"
                        : ""
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${pu.username}`}
                        checked={selectedPendingIds.includes(pu.id)}
                        onChange={(e) =>
                          setSelectedPendingIds((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, pu.id]))
                              : prev.filter((id) => id !== pu.id)
                          )
                        }
                        className="h-4 w-4 accent-amber-600"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-slate-500 whitespace-nowrap">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-bold text-slate-900 whitespace-nowrap">
                      {masked ? maskStudentCode(pu.username) : pu.username}
                    </td>
                    <td className="px-4 py-2.5 text-sm font-medium text-slate-800 whitespace-nowrap">
                      {masked ? maskDisplayName(pu.fullName) : pu.fullName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {pu.phone
                        ? masked
                          ? maskPhone(pu.phone)
                          : pu.phone
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 max-w-[160px] truncate whitespace-nowrap" title={pu.enrollments.map(formatEnrollmentLabel).join(", ")}>
                      {pu.enrollments.length > 0
                        ? pu.enrollments.map(formatEnrollmentLabel).join(", ")
                        : "Chưa chọn lớp"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(pu.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex flex-nowrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyUserId === pu.id}
                          onClick={() => handleApproveUser(pu)}
                          className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>{busyUserId === pu.id ? "Đang xử lý..." : "Duyệt"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyUserId === pu.id}
                          onClick={() => handleRejectPendingUser(pu)}
                          className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Từ chối</span>
                        </button>
                      </div>
                    </td>
                  </StaggerRow>
                ))}
              </tbody>
            </table>
                  </div>

                  {/* Giao diện thẻ cho điện thoại để không phải kéo ngang tìm nút Duyệt/Từ chối */}
                  <div className="space-y-2.5 md:hidden">
                    <label className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả chờ duyệt"
                        checked={
                          pendingUsers.length > 0 &&
                          pendingUsers.every((p) =>
                            selectedPendingIds.includes(p.id)
                          )
                        }
                        onChange={(e) =>
                          setSelectedPendingIds(
                            e.target.checked ? pendingUsers.map((p) => p.id) : []
                          )
                        }
                        className="h-4 w-4 accent-amber-600"
                      />
                      <span>Chọn tất cả ({pendingUsers.length})</span>
                    </label>
                    {pendingUsers.map((pu, idx) => (
                      <div
                        key={pu.id}
                        className="rounded-xl border border-amber-200 bg-white p-3.5 space-y-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${pu.username}`}
                              checked={selectedPendingIds.includes(pu.id)}
                              onChange={(e) =>
                                setSelectedPendingIds((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, pu.id]))
                                    : prev.filter((id) => id !== pu.id)
                                )
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                            />
                            <div className="min-w-0">
                              <div className="break-words font-bold text-slate-900">
                                {masked ? maskDisplayName(pu.fullName) : pu.fullName}
                              </div>
                              <div className="font-mono text-[11px] font-semibold text-slate-600">
                                #{idx + 1} · {masked ? maskStudentCode(pu.username) : pu.username}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-[10px] font-medium tabular-nums text-slate-500">
                            {new Date(pu.createdAt).toLocaleString("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-1 rounded-lg bg-amber-50/50 px-2.5 py-2 text-[11px] text-slate-700">
                          <div>
                            <span className="text-slate-500">SĐT Zalo:</span>{" "}
                            <span className="font-mono font-semibold text-slate-900">
                              {pu.phone
                                ? masked
                                  ? maskPhone(pu.phone)
                                  : pu.phone
                                : "—"}
                            </span>
                          </div>
                          <div className="break-words">
                            <span className="text-slate-500">Lớp đăng ký:</span>{" "}
                            <span className="font-semibold text-slate-900">
                              {pu.enrollments.length > 0
                                ? pu.enrollments.map(formatEnrollmentLabel).join(", ")
                                : "Chưa chọn lớp"}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyUserId === pu.id}
                            onClick={() => handleRejectPendingUser(pu)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Từ chối</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === pu.id}
                            onClick={() => handleApproveUser(pu)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5 shrink-0" />
                            <span>{busyUserId === pu.id ? "Đang xử lý..." : "Duyệt"}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}
      {banner && (
        <div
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Cách 1: Tạo từng tài khoản (Sinh viên / Giảng viên) */}
        <section className="min-w-0 lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900">
              <Plus className="h-5 w-5 shrink-0 text-blue-700" />
              <h2 className="text-base font-bold">
                Cách 1: Tạo tài khoản mới (Sinh viên / Giảng viên)
              </h2>
            </div>
          </div>

          <form onSubmit={handleCreateUser} className="mt-4 space-y-4">
            {/* Vai trò */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Vai trò tài khoản *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      value: "STUDENT" as Role,
                      label: "Sinh viên",
                      icon: GraduationCap,
                    },
                    {
                      value: "TEACHER" as Role,
                      label: "Giảng viên",
                      icon: BookOpenCheck,
                    },
                    {
                      value: "ADMIN" as Role,
                      label: "Quản trị (Admin)",
                      icon: ShieldCheck,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = role === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setRole(item.value)}
                      className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        active
                          ? "border-blue-700 bg-blue-700 text-white shadow-xs"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                      } ${item.value === "ADMIN" ? "col-span-2 sm:col-span-1" : ""}`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {role === "TEACHER"
                    ? "Mã giảng viên / Tên đăng nhập *"
                    : role === "ADMIN"
                    ? "Mã Admin / Tên đăng nhập *"
                    : "Mã sinh viên / Tên đăng nhập *"}
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    role === "TEACHER"
                      ? "VD: GV01"
                      : role === "ADMIN"
                      ? "VD: ADMIN01"
                      : "VD: 23548xxxxx"
                  }
                  className={`w-full min-h-[42px] rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 ${
                    activeConflicts.some((c) => c.field === "username")
                      ? "border-red-400 bg-red-50/40 focus:border-red-600 focus:ring-red-100"
                      : "border-slate-300 focus:border-blue-600 focus:ring-blue-100"
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số điện thoại
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="VD: 0356458178 (có thể bỏ trống)"
                    className={`w-full min-h-[42px] rounded-xl border pl-8 pr-3 py-2 text-sm outline-none focus:ring-2 ${
                      activeConflicts.some((c) => c.field === "phone")
                        ? "border-red-400 bg-red-50/40 focus:border-red-600 focus:ring-red-100"
                        : "border-slate-300 focus:border-blue-600 focus:ring-blue-100"
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Gmail / Email (tự gửi MK tạm nếu có)
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="VD: nguyenvana@gmail.com"
                    className={`w-full min-h-[42px] rounded-xl border pl-8 pr-3 py-2 text-sm outline-none focus:ring-2 ${
                      activeConflicts.some((c) => c.field === "email")
                        ? "border-red-400 bg-red-50/40 focus:border-red-600 focus:ring-red-100"
                        : "border-slate-300 focus:border-blue-600 focus:ring-blue-100"
                    }`}
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngành học
                </label>
                <AnimatedSelect
                  ariaLabel="Ngành học"
                  size="md"
                  value={major}
                  onChange={setMajor}
                  placeholder="-- Chọn ngành học --"
                  options={[
                    { value: "", label: "Chưa chọn ngành học" },
                    ...FBU_MAJOR_OPTIONS.map((m) => ({ value: m, label: m })),
                  ]}
                />
              </div>

              {/* Chọn 1 hoặc nhiều lớp học phần đăng ký */}
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    {role === "TEACHER"
                      ? `Lớp học phần phụ trách / tham gia (${selectedClassIds.length} lớp đã chọn)`
                      : `Lớp học phần đăng ký (${selectedClassIds.length} lớp đã chọn)`}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCustomClassInput((prev) => !prev)}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    {showCustomClassInput ? "Ẩn ô nhập mã lớp mới" : "+ Tạo / thêm theo mã lớp mới"}
                  </button>
                </div>

                {selectedClassIds.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {selectedClassIds.map((cid) => {
                      const cls = props.classes.find((c) => c.id === cid);
                      if (!cls) return null;
                      return (
                        <span
                          key={cid}
                          className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800"
                        >
                          <span>
                            {cls.code} — {formatClassDisplayName(cls.name, cls.code)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleClassSelection(cid)}
                            aria-label={`Bỏ chọn lớp ${cls.code}`}
                            className="rounded-full p-0.5 hover:bg-blue-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="rounded-xl border border-slate-300 bg-slate-50/50 p-2.5 space-y-2">
                  {props.classes.length > 5 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={classPickerQuery}
                        onChange={(e) => setClassPickerQuery(e.target.value)}
                        placeholder="Lọc nhanh mã lớp hoặc tên lớp..."
                        className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-blue-500"
                      />
                    </div>
                  )}

                  {props.classes.length === 0 ? (
                    <div className="py-2 text-center text-xs text-slate-500">
                      Chưa có lớp học phần nào. Hãy bấm &ldquo;+ Tạo / thêm theo mã lớp mới&rdquo;.
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto grid grid-cols-1 gap-1.5 sm:grid-cols-2 pr-0.5">
                      {props.classes
                        .filter((cls) => {
                          const cq = classPickerQuery.trim().toLowerCase();
                          if (!cq) return true;
                          return (
                            cls.code.toLowerCase().includes(cq) ||
                            cls.name.toLowerCase().includes(cq)
                          );
                        })
                        .map((cls) => {
                          const checked = selectedClassIds.includes(cls.id);
                          const isClosedForStudent =
                            role === "STUDENT" && cls.isOpen === false;
                          return (
                            <label
                              key={cls.id}
                              className={`min-w-0 flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                checked
                                  ? "border-blue-500 bg-blue-50 text-blue-950 font-semibold"
                                  : isClosedForStudent
                                  ? "border-slate-200 bg-slate-100/70 text-slate-400"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleClassSelection(cls.id)}
                                className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700"
                              />
                              <div className="min-w-0 flex-1 leading-tight">
                                <div className="truncate font-semibold">
                                  <span className="font-mono text-blue-800">{cls.code}</span>{" "}
                                  — {formatClassDisplayName(cls.name, cls.code)}
                                </div>
                                {isClosedForStudent ? (
                                  <div className="text-[10px] text-rose-600 font-medium">
                                    Lớp đang đóng
                                  </div>
                                ) : role === "TEACHER" && cls.teacherName ? (
                                  <div className="truncate text-[10px] text-slate-500">
                                    GV hiện tại: {cls.teacherName}
                                  </div>
                                ) : null}
                              </div>
                            </label>
                          );
                        })}
                    </div>
                  )}
                </div>

                {showCustomClassInput && (
                  <div className="mt-2">
                    <input
                      type="text"
                      value={customClassCode}
                      onChange={(e) => setCustomClassCode(e.target.value)}
                      placeholder="Nhập mã lớp mới (VD: TIN2-K48A)"
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
                    />
                  </div>
                )}
              </div>
            </div>

            {(checkingConflicts || activeConflicts.length > 0) && (
              <div
                data-testid="admin-create-conflict-alert"
                className={`rounded-xl border p-3.5 text-xs ${
                  activeConflicts.length > 0
                    ? "border-red-300 bg-red-50 text-red-900"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {activeConflicts.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-red-800">
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                      <span>Phát hiện dữ liệu trùng với tài khoản đã có trên hệ thống:</span>
                    </div>
                    <ul className="space-y-1 pl-5 list-disc">
                      {activeConflicts.map((c) => (
                        <li key={`${c.field}-${c.conflictUser.id}`}>
                          <span className="font-semibold">
                            {masked ? maskPiiInText(c.message) : c.message}
                          </span>
                          <span className="ml-1 text-[11px] text-red-700">
                            ({CONFLICT_ROLE_LABELS[c.conflictUser.role]} ·{" "}
                            {c.conflictUser.email
                              ? masked
                                ? maskEmail(c.conflictUser.email)
                                : c.conflictUser.email
                              : "Chưa có Gmail"}{" "}
                            ·{" "}
                            {c.conflictUser.phone
                              ? masked
                                ? maskPhone(c.conflictUser.phone)
                                : c.conflictUser.phone
                              : "Chưa có SĐT"}
                            )
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <span>Đang kiểm tra trùng MSV / Gmail / Số điện thoại...</span>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[44px] rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-blue-800 active:scale-[0.99] disabled:opacity-60"
            >
              {creating ? "Đang tạo tài khoản..." : "Tạo tài khoản & Sinh mật khẩu tạm"}
            </button>
          </form>

          {createdSingleInfo && (
            <div
              data-testid="admin-created-account-result"
              className="mt-4 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 text-xs text-slate-900 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-extrabold text-emerald-900 text-sm">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Tạo tài khoản thành công (đã kích hoạt ngay)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(createdSingleInfo.password, "password")}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    {copiedKey === "password" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === "password" ? "Đã copy MK" : "Copy mật khẩu"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const summaryLines = [
                        `Thông tin tài khoản Learn on FBU:`,
                        `- Họ tên: ${createdSingleInfo.fullName}`,
                        `- Vai trò: ${ROLE_LABEL[createdSingleInfo.role]}`,
                        `- Tên đăng nhập: ${createdSingleInfo.username}`,
                        `- Mật khẩu tạm: ${createdSingleInfo.password}`,
                        ...(createdSingleInfo.major ? [`- Ngành học: ${createdSingleInfo.major}`] : []),
                        ...(createdSingleInfo.assignedClasses.length > 0
                          ? [`- Lớp học phần: ${createdSingleInfo.assignedClasses.join(", ")}`]
                          : []),
                        `Lưu ý: Đăng nhập lần đầu hệ thống yêu cầu đổi sang mật khẩu cá nhân mới.`,
                      ];
                      void copyToClipboard(summaryLines.join("\n"), "summary");
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                  >
                    {copiedKey === "summary" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedKey === "summary" ? "Đã copy thông tin" : "Copy toàn bộ thông tin"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 rounded-xl border border-emerald-200 bg-white p-3">
                <div>
                  <span className="text-slate-500">Họ tên:</span>{" "}
                  <strong>
                    {masked
                      ? maskDisplayName(createdSingleInfo.fullName)
                      : createdSingleInfo.fullName}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Vai trò:</span>{" "}
                  <strong>{ROLE_LABEL[createdSingleInfo.role]}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Tên đăng nhập:</span>{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-blue-800">
                    {masked
                      ? maskStudentCode(createdSingleInfo.username)
                      : createdSingleInfo.username}
                  </code>
                </div>
                <div>
                  <span className="text-slate-500">Mật khẩu tạm:</span>{" "}
                  <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-extrabold text-rose-700 select-all">
                    {createdSingleInfo.password}
                  </code>
                </div>
                {createdSingleInfo.phone && (
                  <div>
                    <span className="text-slate-500">Số điện thoại:</span>{" "}
                    <strong>
                      {masked
                        ? maskPhone(createdSingleInfo.phone)
                        : createdSingleInfo.phone}
                    </strong>
                  </div>
                )}
                {createdSingleInfo.email && (
                  <div>
                    <span className="text-slate-500">Gmail:</span>{" "}
                    <strong className="break-all">
                      {masked
                        ? maskEmail(createdSingleInfo.email)
                        : createdSingleInfo.email}
                    </strong>
                  </div>
                )}
                {createdSingleInfo.major && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Ngành học:</span>{" "}
                    <strong>{createdSingleInfo.major}</strong>
                  </div>
                )}
                {createdSingleInfo.assignedClasses.length > 0 && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Lớp đã vào:</span>{" "}
                    <strong className="text-emerald-800">
                      {createdSingleInfo.assignedClasses.join(", ")}
                    </strong>
                  </div>
                )}
              </div>

              {createdSingleInfo.teacherAssignedNotes.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                  {createdSingleInfo.teacherAssignedNotes.map((note, i) => (
                    <div key={i}>• {note}</div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-amber-800">
                  * Tài khoản được bật sẵn chế độ bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.
                </span>
                {createdSingleInfo.emailTarget ? (
                  createdSingleInfo.emailSent ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Đã gửi Gmail tới{" "}
                      {masked
                        ? maskEmail(createdSingleInfo.emailTarget)
                        : createdSingleInfo.emailTarget}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-900">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Chưa gửi được Gmail ({createdSingleInfo.emailStatus}) — vui lòng copy gửi tay
                    </span>
                  )
                ) : (
                  <span className="rounded-full bg-slate-200/80 px-2.5 py-1 font-semibold text-slate-700">
                    Chưa có Gmail — vui lòng nhấn Copy để gửi người dùng
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Cách 2: Import hàng loạt Excel / CSV */}
        <section className="min-w-0 lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900">
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-700" />
              <h2 className="text-base font-bold">
                Cách 2: Nhập hàng loạt từ Excel / CSV
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="/templates/mau-import-tai-khoan.xlsx"
                download
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                Mẫu .xlsx
              </a>
              <a
                href="/templates/mau-import-tai-khoan.csv"
                download
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                Mẫu .csv
              </a>
            </div>
          </div>

          <div className="mt-3 space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-600">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                Cột chuẩn trong file
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Họ tên",
                  "MSV",
                  "Gmail",
                  "Ngành học",
                  "Lớp tiếng Anh muốn chọn",
                  "Vai trò",
                ].map((col) => (
                  <span
                    key={col}
                    className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {col}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                Cách điền cột lớp
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                Ghi tên tiếng Việt hoặc mã lớp; chọn nhiều lớp ngăn cách bằng dấu phẩy (<span className="font-mono font-semibold text-slate-700">,</span>).
              </p>
              <ul className="space-y-1 text-[11px] text-slate-700">
                <li className="flex flex-wrap items-center gap-1.5">
                  <span>• Tiếng Anh 1..3</span>
                  <span className="text-slate-400">→</span>
                  <code className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-blue-700">
                    TA1..TA3
                  </code>
                </li>
                <li className="flex flex-wrap items-center gap-1.5">
                  <span>• Tiếng Anh chuyên ngành 1..2</span>
                  <span className="text-slate-400">→</span>
                  <code className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-blue-700">
                    CN01, CN02
                  </code>
                </li>
                <li className="flex flex-wrap items-center gap-1.5">
                  <span>• Tiếng Anh chuyên ngành CNTT</span>
                  <span className="text-slate-400">→</span>
                  <code className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-blue-700">
                    CN-CNTT1
                  </code>
                </li>
                <li className="flex flex-wrap items-center gap-1.5">
                  <span>• Tin học 1..2</span>
                  <span className="text-slate-400">→</span>
                  <code className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-blue-700">
                    TIN1, TIN2
                  </code>
                </li>
              </ul>
            </div>

            <div className="border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600">
              Hệ thống tự tạo tên đăng nhập = MSV, sinh mật khẩu tạm và tự gửi qua Gmail.
            </div>
          </div>

          <form onSubmit={handleImportFile} className="mt-4 space-y-3">
            <input
              name="importFile"
              type="file"
              accept=".xlsx,.csv"
              className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-700 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-800"
            />
            <button
              type="submit"
              disabled={importing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              <span>{importing ? "Đang import..." : "Tải lên & Tạo hàng loạt"}</span>
            </button>
          </form>

          {importResult && (
            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div>
                    Đã tạo:{" "}
                    <strong className="text-emerald-700">
                      {importResult.createdCount} tài khoản
                    </strong>{" "}
                    · Bỏ qua/lỗi:{" "}
                    <strong className="text-red-700">{importResult.errorCount}</strong>
                  </div>
                  {importResult.createdCount > 0 && (
                    <div className="text-[11px] text-slate-600">
                      Đã gửi Gmail:{" "}
                      <strong className="text-emerald-700">
                        {importResult.emailSentCount ?? 0}
                      </strong>
                      {(importResult.emailFailedCount ?? 0) > 0 && (
                        <>
                          {" "}
                          · Gửi Gmail lỗi:{" "}
                          <strong className="text-amber-700">
                            {importResult.emailFailedCount}
                          </strong>
                        </>
                      )}
                      {(importResult.noEmailCount ?? 0) > 0 && (
                        <>
                          {" "}
                          · Không có Gmail:{" "}
                          <strong className="text-slate-700">
                            {importResult.noEmailCount}
                          </strong>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {importResult.createdAccounts.length > 0 && (
                  <button
                    type="button"
                    onClick={downloadImportedAccountsCsv}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải bảng tài khoản vừa tạo (.csv)
                  </button>
                )}
              </div>

              {importResult.createdAccounts.length > 0 && (
                <div className="max-h-52 overflow-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">MSV</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">Họ tên</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">Gmail</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">Ngành học</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">Lớp</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">MK tạm</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">Gửi Gmail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importResult.createdAccounts.map((acc) => (
                        <tr key={acc.username}>
                          <td className="px-2.5 py-1.5 font-mono font-semibold whitespace-nowrap">
                            {masked ? maskStudentCode(acc.username) : acc.username}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {masked ? maskDisplayName(acc.fullName) : acc.fullName}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {acc.email
                              ? masked
                                ? maskEmail(acc.email)
                                : acc.email
                              : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {acc.major || "—"}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {acc.classCode}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-blue-700 whitespace-nowrap">
                            {acc.defaultPassword}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {!acc.email ? (
                              <span className="text-slate-500">Không có</span>
                            ) : acc.emailSent ? (
                              <span className="font-semibold text-emerald-700">
                                Đã gửi
                              </span>
                            ) : (
                              <span className="font-semibold text-amber-700">
                                Lỗi ({acc.emailStatus || "FAILED"})
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {importResult.errors.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
                  <div className="font-semibold">Các dòng bị lỗi / trùng (không tạo):</div>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {importResult.errors.map((err, i) => (
                      <li key={i}>
                        Dòng {err.row}: {masked ? maskPiiInText(err.reason) : err.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Danh sách tài khoản */}
      <section
        style={{ overflowAnchor: "none" }}
        className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Danh sách tài khoản
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  activeFilterCount > 0
                    ? "border border-blue-200 bg-blue-50 text-blue-700"
                    : "border border-slate-200 bg-slate-100 text-slate-700"
                }`}
              >
                {isSearchBusy
                  ? "Đang tìm..."
                  : activeFilterCount > 0
                    ? `Khớp ${displayedTotalCount.toLocaleString("vi-VN")} / ${overallCount.toLocaleString("vi-VN")} tài khoản`
                    : `${displayedTotalCount.toLocaleString("vi-VN")} tài khoản`}
              </span>
              {isFiltering && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang lọc...
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap xl:gap-1.5 2xl:gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchUsersInPlace({ page: 1, q: search });
              }}
              className="relative order-1 min-w-0 flex-1 basis-[calc(100%-46px)] xl:basis-auto xl:min-w-[155px]"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, MSV, Gmail, SĐT, ngành, lớp..."
                className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    void fetchUsersInPlace({ page: 1, q: "" });
                    searchInputRef.current?.focus({ preventScroll: true });
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            <AdminPiiMaskToggle iconOnly className="order-2 shrink-0" />

            <div className="order-3 grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:w-full lg:flex-wrap lg:items-center xl:w-auto xl:shrink-0 xl:flex-nowrap xl:gap-1.5 2xl:gap-2">
              <AnimatedSelect
                ariaLabel="Lọc theo vai trò"
                size="sm"
                value={roleFilter}
                onChange={(v) => {
                  setRoleFilter(v);
                  void fetchUsersInPlace({ page: 1, role: v });
                }}
                className="w-full lg:w-auto lg:min-w-[114px]"
                buttonClassName="lg:px-2.5 2xl:px-3"
                options={[
                  { value: "", label: "Tất cả vai trò" },
                  { value: "STUDENT", label: "Sinh viên" },
                  { value: "TEACHER", label: "Giảng viên" },
                  { value: "ADMIN", label: "Admin" },
                ]}
              />

              <AnimatedSelect
                ariaLabel="Lọc theo trạng thái"
                size="sm"
                value={statusFilter}
                onChange={(v) => {
                  setStatusFilter(v);
                  void fetchUsersInPlace({ page: 1, status: v });
                }}
                className="w-full lg:w-auto lg:min-w-[128px]"
                buttonClassName="lg:px-2.5 2xl:px-3"
                options={[
                  { value: "", label: "Tất cả trạng thái" },
                  { value: "ACTIVE", label: "Hoạt động" },
                  { value: "PENDING", label: "Chờ duyệt" },
                  { value: "LOCKED", label: "Đã khóa" },
                  { value: "TRASH", label: `Thùng rác (${trashCount})` },
                ]}
              />

              <AnimatedSelect
                ariaLabel="Lọc theo ngành học"
                size="sm"
                value={majorFilter}
                onChange={(v) => {
                  setMajorFilter(v);
                  void fetchUsersInPlace({ page: 1, major: v });
                }}
                minMenuWidth={240}
                className="w-full lg:w-auto lg:min-w-[112px] lg:max-w-[148px] 2xl:max-w-[165px]"
                buttonClassName="lg:px-2.5 2xl:px-3"
                options={majorSelectOptions}
              />

              <AnimatedSelect
                ariaLabel="Lọc theo lớp học phần"
                size="sm"
                value={classFilter}
                onChange={(v) => {
                  setClassFilter(v);
                  void fetchUsersInPlace({ page: 1, classId: v });
                }}
                className="w-full lg:w-auto lg:min-w-[100px] lg:max-w-[138px] 2xl:max-w-[155px]"
                buttonClassName="lg:px-2.5 2xl:px-3"
                options={[
                  { value: "", label: "Tất cả lớp" },
                  ...props.classes.map((cls) => ({
                    value: cls.id,
                    label: `${cls.code} — ${formatClassDisplayName(cls.name, cls.code)}`,
                  })),
                ]}
              />

              <AnimatedSelect
                ariaLabel="Lọc gói Premium hoặc Thường"
                size="sm"
                value={tierFilter}
                onChange={(v) => {
                  setTierFilter(v);
                  void fetchUsersInPlace({ page: 1, tier: v });
                }}
                className="w-full lg:w-auto lg:min-w-[94px]"
                buttonClassName="lg:px-2.5 2xl:px-3"
                options={[
                  { value: "", label: "Tất cả gói" },
                  { value: "premium", label: "Premium" },
                  { value: "standard", label: "Thường" },
                ]}
              />

              <AnimatedSelect
                ariaLabel="Lọc Online hoặc Offline"
                size="sm"
                value={onlineFilter}
                onChange={(v) => {
                  setOnlineFilter(v);
                  void fetchUsersInPlace({ page: 1, online: v });
                }}
                className="w-full lg:w-auto lg:min-w-[98px]"
                buttonClassName="lg:px-2.5 2xl:px-3"
                options={[
                  { value: "", label: "Tất cả" },
                  { value: "online", label: "Đang online" },
                  { value: "offline", label: "Offline" },
                ]}
              />

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  data-testid="admin-clear-filters-btn"
                  onClick={handleClearAllFilters}
                  className="inline-flex h-[38px] w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.97] lg:w-auto 2xl:px-3"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>Xóa lọc ({activeFilterCount})</span>
                </button>
              )}

              <button
                type="button"
                data-testid="admin-trash-filter-btn"
                onClick={() => {
                  const next = statusFilter === "TRASH" ? "" : "TRASH";
                  setStatusFilter(next);
                  void fetchUsersInPlace({ page: 1, status: next });
                }}
                className={`inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition active:scale-[0.97] 2xl:px-3 ${
                  activeFilterCount > 0
                    ? "col-span-1 sm:col-span-2 lg:col-span-1 w-full lg:w-auto"
                    : "col-span-2 sm:col-span-3 lg:col-span-1 w-full lg:w-auto"
                } ${
                  statusFilter === "TRASH"
                    ? "border-rose-500 bg-rose-600 text-white shadow-xs"
                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Thùng rác ({trashCount})</span>
              </button>
            </div>
          </div>
        </div>

        {filterError && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {filterError}
          </div>
        )}

        <div
          className={`mt-4 min-h-[280px] transition-opacity duration-200 ${
            isFiltering ? "opacity-65" : "opacity-100"
          }`}
          style={{ overflowAnchor: "none" }}
        >
          {/* Desktop table — 1 hàng gọn đẹp, tách cột rõ ràng, vừa khít màn hình máy tính */}
          <div className="hidden lg:block overflow-x-auto">
            <table
              data-testid="admin-users-desktop-table"
              className="w-full min-w-[1140px] table-fixed border-collapse text-left text-sm"
            >
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-bold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="w-[15%] py-2.5 px-2 text-left align-middle whitespace-nowrap">
                    Họ và tên
                  </th>
                  <th className="w-[8.5%] py-2.5 px-1.5 text-left align-middle whitespace-nowrap">
                    Tài khoản
                  </th>
                  <th className="w-[6%] py-2.5 px-1 text-center align-middle whitespace-nowrap">
                    Vai trò
                  </th>
                  <th className="w-[6%] py-2.5 px-1 text-center align-middle whitespace-nowrap">
                    Gói
                  </th>
                  <th className="w-[18%] py-2.5 px-2 text-left align-middle whitespace-nowrap">
                    Gmail / SĐT Zalo
                  </th>
                  <th className="w-[15%] py-2.5 px-1.5 text-left align-middle whitespace-nowrap">
                    Ngành
                  </th>
                  <th className="w-[8%] py-2.5 px-1.5 text-left align-middle whitespace-nowrap">
                    Lớp
                  </th>
                  <th
                    className="w-[9%] py-2.5 px-1.5 text-left align-middle whitespace-nowrap"
                    title="Ngày tạo tài khoản và ngày được duyệt vào web"
                  >
                    Tạo / Duyệt
                  </th>
                  <th className="w-[7%] py-2.5 px-1 text-center align-middle whitespace-nowrap">
                    Trạng thái
                  </th>
                  <th className="w-[7.5%] py-2.5 px-1 text-center align-middle whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-sm text-slate-500">
                      {isSearchBusy
                        ? "Đang tìm tài khoản phù hợp..."
                        : "Không có tài khoản nào khớp bộ lọc."}
                      {!isSearchBusy && activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={handleClearAllFilters}
                          className="ml-2 font-semibold text-blue-700 hover:underline"
                        >
                          Xóa bộ lọc
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  users.map((u, idx) => {
                    const requestedParts = formatDateTimeParts(u.createdAt);
                    const approvedParts =
                      u.status !== "PENDING"
                        ? formatDateTimeParts(u.approvedAt)
                        : null;
                    const effectiveOnline =
                      Boolean(u.isOnline) || u.id === props.currentAdminId;
                    const classLabels = Array.from(
                      new Set([
                        ...u.enrollments.map(formatEnrollmentLabel),
                        ...(u.managedClasses ?? []).map((mc) => `${mc.code} (GV)`),
                      ])
                    );
                    const visibleClasses = classLabels.slice(0, 2);
                    const remainingClassCount = Math.max(0, classLabels.length - 2);
                    const rawDisplayUsername = u.deletedAt
                      ? u.deletedOriginalUsername || u.username
                      : u.username;
                    const rawDisplayPhone = u.deletedAt
                      ? u.deletedOriginalPhone || u.phone
                      : u.phone;
                    const rawDisplayEmail = u.deletedAt
                      ? u.deletedOriginalEmail || u.email
                      : u.email;
                    const displayUsername = masked
                      ? maskStudentCode(rawDisplayUsername)
                      : rawDisplayUsername;
                    const displayPhone = rawDisplayPhone
                      ? masked
                        ? maskPhone(rawDisplayPhone)
                        : rawDisplayPhone
                      : null;
                    const displayEmail = rawDisplayEmail
                      ? masked
                        ? maskEmail(rawDisplayEmail)
                        : rawDisplayEmail
                      : null;
                    const emailHoverTitle = masked
                      ? undefined
                      : [rawDisplayEmail, rawDisplayPhone ? `SĐT Zalo: ${rawDisplayPhone}` : null]
                          .filter(Boolean)
                          .join(" · ") || undefined;

                    return (
                      <tr
                        key={u.id}
                        data-user-username={rawDisplayUsername.toUpperCase()}
                        className={`transition-colors duration-150 hover:bg-blue-50/40 ${
                          highlightUsername &&
                          rawDisplayUsername.toUpperCase() === highlightUsername
                            ? "fbu-notif-highlight bg-blue-50/70"
                            : ""
                        }`}
                      >
                        {/* 1. Tài khoản: STT + Online/Offline + Tên riêng (+ biệt danh nhỏ bên dưới nếu có) */}
                        <td className="py-2.5 px-2 align-middle">
                          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-1.5">
                            <span className="flex h-[18px] shrink-0 items-center gap-1.5">
                              <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                                {(safeUserPage - 1) * props.pageSize + idx + 1}.
                              </span>
                              <span
                                title={effectiveOnline ? "Đang online" : "Offline"}
                                aria-label={effectiveOnline ? "Đang online" : "Offline"}
                                className={`h-2 w-2 rounded-full ${
                                  effectiveOnline ? "bg-emerald-500" : "bg-slate-400"
                                }`}
                              />
                            </span>
                            <span
                              title={`${masked ? maskDisplayName(u.fullName) : u.fullName} (${effectiveOnline ? "Đang online" : "Offline"})`}
                              className="min-w-0 line-clamp-2 break-words text-[13px] font-semibold leading-[18px] text-slate-900"
                            >
                              {masked ? maskDisplayName(u.fullName) : u.fullName}
                            </span>
                            {u.role === "STUDENT" && u.nickname?.trim() && (
                              <span
                                data-testid="student-nickname"
                                title={`Biệt danh: ${u.nickname.trim()}`}
                                className="col-start-2 mt-0.5 min-w-0 truncate text-[10px] leading-tight text-slate-500"
                              >
                                Biệt danh:{" "}
                                <span className="font-medium text-slate-600">
                                  {u.nickname.trim()}
                                </span>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 2. Mã đăng nhập riêng (1 hàng) */}
                        <td className="py-2.5 px-1.5 align-middle">
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            <span
                              title={displayUsername}
                              className="inline-block max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700"
                            >
                              {displayUsername}
                            </span>
                            {u.isDefaultPassword && (
                              <span
                                title="Đang dùng mật khẩu mặc định"
                                className="shrink-0 text-amber-600"
                              >
                                <KeyRound className="h-3 w-3" />
                              </span>
                            )}
                            {u.isTestAccount && (
                              <span
                                title="Tài khoản test (Ẩn khỏi lớp)"
                                className="shrink-0 text-purple-600"
                              >
                                <EyeOff className="h-3 w-3" />
                              </span>
                            )}
                            {u.role === "STUDENT" && u.showOnLeaderboard === false && (
                              <span
                                data-testid={`admin-user-hidden-bpt-${u.id}`}
                                title="Sinh viên đang ẩn tên khỏi Bảng Phong Thần công khai"
                                className="inline-flex shrink-0 items-center gap-0.5 rounded border border-slate-300 bg-slate-100 px-1 py-0.5 text-[9px] font-bold leading-none text-slate-700"
                              >
                                <EyeOff className="h-2.5 w-2.5" />
                                <span>Ẩn BPT</span>
                              </span>
                            )}
                            {renderAnomalyBadge(u, true)}
                          </div>
                        </td>

                        {/* 3. Vai trò riêng (1 hàng) */}
                        <td className="py-2.5 px-1 text-center align-middle">
                          <div className="flex items-center justify-center">
                            {renderRoleBadge(u)}
                          </div>
                        </td>

                        {/* 4. Gói riêng (1 hàng) */}
                        <td className="py-2.5 px-1 text-center align-middle">
                          <div className="flex items-center justify-center">
                            {renderTierBadge(u)}
                          </div>
                        </td>

                        {/* 5. Gmail & SĐT Zalo (2 dòng gọn, luôn hiện rõ số Zalo hoặc dấu gạch) */}
                        <td
                          className="py-2 px-2 align-middle"
                          title={emailHoverTitle}
                        >
                          <div className="min-w-0 space-y-0.5 leading-tight">
                            {displayEmail ? (
                              <span
                                title={displayEmail}
                                className="block w-full break-all text-xs leading-snug text-slate-700"
                              >
                                {displayEmail}
                              </span>
                            ) : (
                              <span className="block text-xs text-slate-400">—</span>
                            )}
                            <div className="flex min-w-0 items-center gap-1">
                              <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                              {displayPhone ? (
                                <span className="truncate font-mono text-[11px] text-slate-600">
                                  {displayPhone}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* 6. Ngành riêng (tối đa 2 dòng để đọc đầy đủ tên ngành) */}
                        <td
                          className="py-2.5 px-1.5 align-middle"
                          title={u.major || undefined}
                        >
                          {u.major ? (
                            <span className="block w-full line-clamp-2 break-words text-xs font-medium leading-snug text-blue-700">
                              {u.major}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        {/* 7. Lớp (tối đa 2 lớp + số lớp còn lại, tự xuống dòng khi hẹp) */}
                        <td
                          className="py-2.5 px-1.5 align-middle"
                          title={classLabels.length > 0 ? classLabels.join(", ") : undefined}
                        >
                          {classLabels.length > 0 ? (
                            <div className="flex min-w-0 flex-wrap items-center gap-1">
                              {visibleClasses.map((label) => (
                                <span
                                  key={label}
                                  className="inline-block min-w-0 truncate rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700"
                                >
                                  {label}
                                </span>
                              ))}
                              {remainingClassCount > 0 && (
                                <span className="inline-flex shrink-0 items-center rounded border border-blue-200 bg-blue-50 px-1 py-0.5 text-[10px] font-bold text-blue-700">
                                  +{remainingClassCount}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        {/* 8. Tạo / Duyệt hoặc Xóa / Hạn thùng rác */}
                        <td
                          className="py-2 px-1.5 align-middle"
                          title={
                            u.deletedAt
                              ? `Ngày xóa: ${formatDateTimeParts(u.deletedAt)?.full || "—"} | Tự xóa vĩnh viễn: ${formatDateTimeParts(u.purgeAt)?.full || "—"}${u.deletedByName ? ` | Admin: ${u.deletedByName}` : ""}`
                              : `Ngày tạo: ${requestedParts?.full || "—"} | Ngày duyệt: ${
                                  u.status === "PENDING"
                                    ? "Chờ duyệt"
                                    : approvedParts?.full || "Tạo trực tiếp"
                                }`
                          }
                        >
                          {u.deletedAt ? (
                            <div className="space-y-0.5 text-[10px] xl:text-[10.5px] leading-tight">
                              <div className="flex items-center gap-1 whitespace-nowrap">
                                <span className="text-slate-400">Xóa:</span>
                                <span className="font-medium tabular-nums text-rose-700">
                                  {formatDateTimeParts(u.deletedAt)?.date || "—"}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 whitespace-nowrap">
                                <span className="text-slate-400">Hạn:</span>
                                <span className="font-semibold tabular-nums text-rose-800">
                                  {formatDateTimeParts(u.purgeAt)?.date || "—"}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5 text-[10px] xl:text-[10.5px] leading-tight">
                              <div className="flex items-center gap-1 whitespace-nowrap">
                                <span className="text-slate-400">Tạo:</span>
                                <span className="font-medium tabular-nums text-slate-700">
                                  {requestedParts?.date || "—"}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 whitespace-nowrap">
                                <span className="text-slate-400">Duyệt:</span>
                                {u.status === "PENDING" ? (
                                  <span className="font-semibold text-amber-700">
                                    Chờ duyệt
                                  </span>
                                ) : approvedParts ? (
                                  <span className="font-medium tabular-nums text-emerald-700">
                                    {approvedParts.date}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Trực tiếp</span>
                                )}
                              </div>
                            </div>
                          )}
                        </td>

                        {/* 9. Trạng thái (căn giữa, 1 hàng) */}
                        <td className="py-2.5 px-1 text-center align-middle">
                          <div className="flex items-center justify-center">
                            {renderStatusBadge(u)}
                          </div>
                        </td>

                        {/* 10. Thao tác (nút chính ngoài + menu ba chấm, 1 hàng) */}
                        <td className="py-2.5 px-1 text-center align-middle">
                          <div className="flex items-center justify-center">
                            {renderUserActions(u)}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Điện thoại & máy tính bảng (<1024px): thẻ dọc gọn đẹp */}
          <div
            data-testid="admin-users-mobile-cards"
            className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden"
          >
            {users.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                <p>
                  {isSearchBusy
                    ? "Đang tìm tài khoản phù hợp..."
                    : "Không có tài khoản nào khớp bộ lọc."}
                </p>
                {!isSearchBusy && activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            ) : (
              users.map((u, idx) => {
                const requestedParts = formatDateTimeParts(u.createdAt);
                const approvedParts =
                  u.status !== "PENDING"
                    ? formatDateTimeParts(u.approvedAt)
                    : null;
                const effectiveOnline =
                  Boolean(u.isOnline) || u.id === props.currentAdminId;
                const classLabels = Array.from(
                  new Set([
                    ...u.enrollments.map(formatEnrollmentLabel),
                    ...(u.managedClasses ?? []).map((mc) => `${mc.code} (GV)`),
                  ])
                );
                const visibleClasses = classLabels.slice(0, 2);
                const remainingClassCount = Math.max(0, classLabels.length - 2);
                const rawDisplayUsername = u.deletedAt
                  ? u.deletedOriginalUsername || u.username
                  : u.username;
                const rawDisplayPhone = u.deletedAt
                  ? u.deletedOriginalPhone || u.phone
                  : u.phone;
                const rawDisplayEmail = u.deletedAt
                  ? u.deletedOriginalEmail || u.email
                  : u.email;
                const displayUsername = masked
                  ? maskStudentCode(rawDisplayUsername)
                  : rawDisplayUsername;
                const displayPhone = rawDisplayPhone
                  ? masked
                    ? maskPhone(rawDisplayPhone)
                    : rawDisplayPhone
                  : null;
                const displayEmail = rawDisplayEmail
                  ? masked
                    ? maskEmail(rawDisplayEmail)
                    : rawDisplayEmail
                  : null;

                return (
                  <div
                    key={u.id}
                    data-user-username={rawDisplayUsername.toUpperCase()}
                    className={`min-w-0 rounded-2xl border bg-white p-3.5 shadow-sm space-y-2.5 ${
                      highlightUsername &&
                      rawDisplayUsername.toUpperCase() === highlightUsername
                        ? "fbu-notif-highlight border-blue-400"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        {/* Tên riêng */}
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-400">
                            #{(safeUserPage - 1) * props.pageSize + idx + 1}
                          </span>
                          <span
                            title={effectiveOnline ? "Đang online" : "Offline"}
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                              effectiveOnline ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">
                            {masked ? maskDisplayName(u.fullName) : u.fullName}
                          </span>
                        </div>

                        {/* Mã đăng nhập riêng + Online/Offline */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {displayUsername}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              effectiveOnline
                                ? "text-emerald-700"
                                : "text-slate-500"
                            }`}
                          >
                            · {effectiveOnline ? "Online" : "Offline"}
                          </span>
                        </div>

                        {/* Vai trò và gói riêng */}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {renderRoleBadge(u)}
                          {renderTierBadge(u)}
                          {u.isDefaultPassword && (
                            <span className="inline-flex items-center rounded-md border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium leading-none text-amber-800">
                              MK mặc định
                            </span>
                          )}
                          {u.isTestAccount && (
                            <span className="inline-flex items-center rounded-md border border-purple-200/80 bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-purple-800">
                              Ẩn lớp
                            </span>
                          )}
                          {u.role === "STUDENT" && u.showOnLeaderboard === false && (
                            <span
                              title="Sinh viên đang ẩn tên khỏi Bảng Phong Thần công khai"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-700"
                            >
                              <EyeOff className="h-2.5 w-2.5" />
                              Ẩn BPT
                            </span>
                          )}
                          {renderAnomalyBadge(u)}
                        </div>
                      </div>

                      <div className="shrink-0 flex justify-center">
                        {renderStatusBadge(u)}
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 p-2.5 text-xs space-y-1.5">
                      {displayEmail && (
                        <div
                          className="flex min-w-0 items-center gap-1.5"
                          title={masked ? undefined : u.email || undefined}
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="min-w-0 flex-1 break-all leading-snug text-slate-700">
                            {displayEmail}
                          </span>
                        </div>
                      )}
                      <div
                        className="flex min-w-0 items-center gap-1.5"
                        title={
                          masked
                            ? undefined
                            : u.phone
                            ? `SĐT Zalo: ${u.phone}`
                            : "Chưa nhập SĐT Zalo"
                        }
                      >
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="text-[11px] text-slate-500">Zalo:</span>
                        {displayPhone ? (
                          <span className="font-mono text-slate-800">
                            {displayPhone}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                      {u.major && (
                        <div className="flex min-w-0 items-center gap-1.5">
                          <GraduationCap className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                          <span className="min-w-0 flex-1 truncate font-medium text-blue-700">
                            {u.major}
                          </span>
                        </div>
                      )}
                      {classLabels.length > 0 && (
                        <div
                          className="flex flex-wrap items-center gap-1 pt-0.5"
                          title={classLabels.join(", ")}
                        >
                          <span className="text-[11px] text-slate-500">Lớp:</span>
                          {visibleClasses.map((label) => (
                            <span
                              key={label}
                              className="inline-flex max-w-full truncate rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                            >
                              {label}
                            </span>
                          ))}
                          {remainingClassCount > 0 && (
                            <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                              +{remainingClassCount}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-1.5 text-[11px]">
                        <div>
                          <span className="text-slate-400">Tạo: </span>
                          <strong className="tabular-nums text-slate-800">
                            {requestedParts?.date || "—"}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Duyệt: </span>
                          {u.status === "PENDING" ? (
                            <strong className="text-amber-700">Chờ duyệt</strong>
                          ) : approvedParts ? (
                            <strong className="tabular-nums text-emerald-700">
                              {approvedParts.date}
                            </strong>
                          ) : (
                            <span className="font-medium text-slate-600">
                              Trực tiếp
                            </span>
                          )}
                        </div>
                      </div>

                      {u.deletedAt && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-[11px] text-rose-900 space-y-0.5">
                          <div>
                            Xóa:{" "}
                            <strong className="tabular-nums">
                              {formatDateTimeParts(u.deletedAt)?.full || "—"}
                            </strong>
                            {" · "}Tự xóa:{" "}
                            <strong className="tabular-nums">
                              {formatDateTimeParts(u.purgeAt)?.date || "—"}
                            </strong>
                          </div>
                          {u.deletedByName && (
                            <div>Admin xóa: <strong>{u.deletedByName}</strong></div>
                          )}
                          {u.deletedReason && (
                            <div className="break-words">Lý do: {u.deletedReason}</div>
                          )}
                        </div>
                      )}

                      {!u.deletedAt && u.status === "LOCKED" && (
                        <div className="rounded-lg border border-red-200 bg-red-50/80 px-2.5 py-1.5 text-[11px] text-red-900 space-y-0.5">
                          <div>
                            Khóa:{" "}
                            <strong className="tabular-nums">
                              {formatDateTimeParts(u.lockedAt)?.full || "—"}
                            </strong>
                            {" · "}Hạn:{" "}
                            <strong className="tabular-nums">
                              {u.lockedUntil
                                ? formatDateTimeParts(u.lockedUntil)?.full || "—"
                                : "Vĩnh viễn"}
                            </strong>
                          </div>
                          {u.lockedByName && (
                            <div>Admin khóa: <strong>{u.lockedByName}</strong></div>
                          )}
                          {u.lockReason && (
                            <div className="break-words">Lý do: {u.lockReason}</div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-0.5">{renderUserActions(u, true)}</div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <PaginationBar
          page={safeUserPage}
          totalPages={displayedTotalPages}
          totalItems={displayedTotalCount}
          pageSize={props.pageSize}
          itemLabel="tài khoản"
          onPageChange={(nextPage) => void fetchUsersInPlace({ page: nextPage })}
        />
      </section>

      <AnimatedModal
        open={Boolean(resetConfirmUser)}
        onClose={() => {
          setResetConfirmUser(null);
          setResetConfirmRequestId(null);
        }}
        maxWidthClass="max-w-md"
      >
        {resetConfirmUser && (
          <>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận đặt lại mật khẩu
              </h3>
              <button
                type="button"
                onClick={() => {
                  setResetConfirmUser(null);
                  setResetConfirmRequestId(null);
                }}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Hệ thống sẽ sinh ngẫu nhiên một mật khẩu mới (hiển thị một lần cho Quản trị viên ngay sau khi xác nhận, đồng thời tự động gửi qua Gmail nếu tài khoản đã lưu Gmail trong hồ sơ) cho tài khoản{" "}
              <strong>
                {masked
                  ? maskDisplayName(resetConfirmUser.fullName)
                  : resetConfirmUser.fullName}{" "}
                (
                {masked
                  ? maskStudentCode(resetConfirmUser.username)
                  : resetConfirmUser.username}
                )
              </strong>
              . Người dùng sẽ bị đăng xuất khỏi mọi phiên hiện tại và có thể{" "}
              <strong className="text-emerald-700">
                đăng nhập vào thẳng web bằng mật khẩu mới này
              </strong>{" "}
              (không bắt buộc đổi mật khẩu).
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setResetConfirmUser(null);
                  setResetConfirmRequestId(null);
                }}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyUserId === resetConfirmUser.id}
                onClick={() =>
                  void handleResetPassword(resetConfirmUser, resetConfirmRequestId)
                }
                className="whitespace-nowrap rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Xác nhận đặt lại mật khẩu
              </button>
            </div>
          </>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(deleteConfirmUser)}
        onClose={() => {
          setDeleteConfirmUser(null);
          setDeleteReason("");
          setDeleteConfirmAdminChecked(false);
          setDeleteConfirmAdminUsername("");
        }}
        maxWidthClass="max-w-md"
        panelClassName="p-6 border-red-200"
      >
        {deleteConfirmUser && (
          <div data-testid="delete-user-modal" className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-red-700 flex items-center gap-2">
                <Trash2 className="h-4 w-4 shrink-0" />
                Xóa tài khoản vào thùng rác (30 ngày)
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmUser(null);
                  setDeleteReason("");
                  setDeleteConfirmAdminChecked(false);
                  setDeleteConfirmAdminUsername("");
                }}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-700">
              Tài khoản{" "}
              <strong>
                {masked
                  ? maskDisplayName(deleteConfirmUser.fullName)
                  : deleteConfirmUser.fullName}{" "}
                (
                {masked
                  ? maskStudentCode(deleteConfirmUser.username)
                  : deleteConfirmUser.username}
                )
              </strong>{" "}
              sẽ <strong>mất khỏi danh sách ngay</strong>, <strong>bị đăng xuất &amp; chặn ngay</strong>, và lưu trong thùng rác <strong>30 ngày</strong> (giữ nguyên lớp học, điểm số và <strong>{deleteConfirmUser._count.attempts} lượt làm bài</strong> để khôi phục như chưa xóa). Sau 30 ngày hệ thống tự xóa vĩnh viễn.
            </p>

            {deleteConfirmUser.role === "ADMIN" && (
              <div
                data-testid="delete-admin-protection-box"
                className="space-y-2.5 rounded-xl border-2 border-red-300 bg-red-50 p-3 text-xs text-red-900"
              >
                <div className="flex items-center gap-1.5 font-extrabold text-red-800">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    {deleteConfirmUser.isPrimaryAdmin
                      ? "Cảnh báo: Đây là tài khoản Admin chính!"
                      : "Cảnh báo: Đây là tài khoản Quản trị viên!"}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Để tránh xóa nhầm, vui lòng xác nhận rõ bằng cách tích chọn, nhập chính xác mã tài khoản{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-red-800">
                    {deleteConfirmUser.username}
                  </code>{" "}
                  và ghi rõ lý do (tối thiểu 5 ký tự).
                </p>
                <label className="flex cursor-pointer items-start gap-2 text-[11px] font-semibold">
                  <input
                    type="checkbox"
                    data-testid="delete-admin-confirm-checkbox"
                    checked={deleteConfirmAdminChecked}
                    onChange={(e) => setDeleteConfirmAdminChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-red-400 text-red-600"
                  />
                  <span>
                    Tôi xác nhận rõ muốn chuyển tài khoản{" "}
                    {deleteConfirmUser.isPrimaryAdmin ? "Admin chính" : "Admin"} này vào thùng rác.
                  </span>
                </label>
                <input
                  type="text"
                  data-testid="delete-admin-confirm-username"
                  value={deleteConfirmAdminUsername}
                  onChange={(e) => setDeleteConfirmAdminUsername(e.target.value)}
                  placeholder={`Nhập lại chính xác: ${deleteConfirmUser.username}`}
                  className="w-full rounded-lg border border-red-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-red-600"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Lý do xóa{" "}
                {deleteConfirmUser.role === "ADMIN"
                  ? "(bắt buộc, tối thiểu 5 ký tự)"
                  : "(tùy chọn, sẽ gửi Gmail & báo giảng viên liên quan)"}
              </label>
              <input
                type="text"
                data-testid="delete-user-reason-input"
                maxLength={300}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="VD: Theo yêu cầu hoặc tài khoản tạo nhầm..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-red-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmUser(null);
                  setDeleteReason("");
                  setDeleteConfirmAdminChecked(false);
                  setDeleteConfirmAdminUsername("");
                }}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="confirm-trash-user-btn"
                disabled={
                  busyUserId === deleteConfirmUser.id ||
                  (deleteConfirmUser.role === "ADMIN" &&
                    (!deleteConfirmAdminChecked ||
                      deleteConfirmAdminUsername.trim().toUpperCase() !==
                        deleteConfirmUser.username.trim().toUpperCase() ||
                      deleteReason.trim().length < 5))
                }
                onClick={() => void handleDeleteUser(deleteConfirmUser)}
                className="whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busyUserId === deleteConfirmUser.id
                  ? "Đang chuyển..."
                  : "Xác nhận xóa vào thùng rác"}
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      {/* Modal Tặng / Gia hạn Premium */}
      <AnimatedModal
        open={Boolean(premiumModalUser)}
        onClose={() => setPremiumModalUser(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-6 border-amber-200"
      >
        {premiumModalUser && (
          <div data-testid="premium-modal" className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-amber-800 flex items-center gap-2">
                <Crown className="h-4 w-4 shrink-0" />
                Quản lý Premium: {premiumModalUser.username}
              </h3>
              <button
                type="button"
                onClick={() => setPremiumModalUser(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPremiumModalMode("DAYS")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  premiumModalMode === "DAYS"
                    ? "border-amber-500 bg-amber-50 text-amber-900"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                Theo số ngày
              </button>
              <button
                type="button"
                onClick={() => setPremiumModalMode("PERMANENT")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  premiumModalMode === "PERMANENT"
                    ? "border-amber-500 bg-amber-50 text-amber-900"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                Vĩnh viễn
              </button>
            </div>
            <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
              {premiumModalMode === "PERMANENT"
                ? (premiumModalUser.premiumBonusCoins ?? 0) > 0
                  ? "Tài khoản này đã từng nhận 1.000 Xu Chăm quà Premium vĩnh viễn trước đó (mỗi tài khoản chỉ nhận 1 lần)."
                  : "Premium vĩnh viễn tặng kèm +1.000 Xu Chăm (1 lần duy nhất) và ghi rõ trong thông báo gửi sinh viên."
                : premiumModalMode === "DAYS"
                ? "Tặng Premium theo số ngày không tặng kèm Xu Chăm. Chỉ gói Premium vĩnh viễn mới tặng +1.000 Xu Chăm."
                : "Tài khoản sẽ quay về gói Thường (3 lượt/ngày/bài)."}
            </p>
            {premiumModalMode === "DAYS" && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {[7, 14, 30, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setPremiumModalDays(String(d))}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        premiumModalDays === String(d)
                          ? "border-amber-500 bg-amber-100 text-amber-900"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {d} ngày
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={premiumModalDays}
                  onChange={(e) => setPremiumModalDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-amber-500"
                  placeholder="Số ngày (1 - 3650)"
                />
              </div>
            )}
            {premiumModalUser.isPremium && (
              <button
                type="button"
                onClick={() => setPremiumModalMode("REVOKE")}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  premiumModalMode === "REVOKE"
                    ? "border-red-500 bg-red-50 text-red-800"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Chuyển về gói Thường (hủy Premium)
              </button>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPremiumModalUser(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPremium(premiumModalUser)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                  premiumModalMode === "REVOKE"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {premiumModalMode === "REVOKE"
                  ? "Xác nhận về gói Thường"
                  : premiumModalMode === "PERMANENT"
                  ? "Tặng Premium vĩnh viễn"
                  : `Tặng Premium ${premiumModalDays} ngày`}
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      {/* Modal Xác nhận Mở khóa / Mở khóa sớm (bắt buộc xác nhận trước khi mở thật) */}
      <AnimatedModal
        open={Boolean(unlockConfirmUser)}
        onClose={() => setUnlockConfirmUser(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-5 sm:p-6 border-emerald-200"
      >
        {unlockConfirmUser &&
          (() => {
            const isEarlyUnlock = Boolean(
              unlockConfirmUser.lockedUntil &&
                new Date(unlockConfirmUser.lockedUntil).getTime() >
                  unlockConfirmNowMs
            );
            const startText =
              formatDateTimeParts(unlockConfirmUser.lockedAt)?.full ||
              "Chưa ghi nhận";
            const oldUntilText = unlockConfirmUser.lockedUntil
              ? `${
                  formatDateTimeParts(unlockConfirmUser.lockedUntil)?.full || "—"
                } (giờ Việt Nam)`
              : "Vĩnh viễn (không tự mở)";
            const displayName = masked
              ? maskDisplayName(unlockConfirmUser.fullName)
              : unlockConfirmUser.fullName;
            const displayUsername = masked
              ? maskStudentCode(unlockConfirmUser.username)
              : unlockConfirmUser.username;
            const displayEmail = unlockConfirmUser.email
              ? masked
                ? maskEmail(unlockConfirmUser.email)
                : unlockConfirmUser.email
              : null;

            return (
              <div data-testid="unlock-confirm-modal" className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="flex items-center gap-2 text-base font-bold text-emerald-700">
                      <Unlock className="h-4 w-4 shrink-0" />
                      <span>
                        {isEarlyUnlock
                          ? "Xác nhận mở khóa sớm"
                          : "Xác nhận mở khóa tài khoản"}
                      </span>
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      Vui lòng kiểm tra kỹ thông tin khóa hiện tại trước khi mở
                      khóa. Bấm Hủy sẽ không thay đổi gì.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng hộp xác nhận mở khóa"
                    onClick={() => setUnlockConfirmUser(null)}
                    className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                    <div className="min-w-0">
                      <div
                        data-testid="unlock-confirm-fullname"
                        className="truncate text-sm font-bold text-slate-900"
                      >
                        {displayName}
                      </div>
                      <div
                        data-testid="unlock-confirm-username"
                        className="font-mono text-xs text-slate-600"
                      >
                        Mã tài khoản: <strong>{displayUsername}</strong>
                      </div>
                    </div>
                    <span
                      data-testid="unlock-confirm-role"
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        unlockConfirmUser.role === "ADMIN"
                          ? "bg-purple-100 text-purple-800"
                          : unlockConfirmUser.role === "TEACHER"
                          ? "bg-blue-100 text-blue-800"
                          : "bg-slate-200 text-slate-800"
                      }`}
                    >
                      {ROLE_LABEL[unlockConfirmUser.role]}
                      {unlockConfirmUser.isPrimaryAdmin ? " chính" : ""}
                    </span>
                  </div>

                  <div className="space-y-1.5 pt-0.5 leading-relaxed">
                    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <span className="shrink-0 font-semibold text-slate-600">
                        Giờ bắt đầu khóa:
                      </span>
                      <span
                        data-testid="unlock-confirm-locked-at"
                        className="font-mono text-slate-900 sm:text-right"
                      >
                        {startText}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <span className="shrink-0 font-semibold text-slate-600">
                        Hạn khóa cũ:
                      </span>
                      <span
                        data-testid="unlock-confirm-locked-until"
                        className="font-mono font-bold text-red-700 sm:text-right"
                      >
                        {oldUntilText}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-semibold text-slate-600">
                        Lý do khóa:
                      </span>
                      <div
                        data-testid="unlock-confirm-lock-reason"
                        className="break-words rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-red-900"
                      >
                        {unlockConfirmUser.lockReason?.trim() || "Không ghi lý do"}
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  data-testid="unlock-confirm-notify-info"
                  className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs leading-relaxed text-blue-900"
                >
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-bold">
                      Thông báo sẽ gửi khi bấm Mở khóa:
                    </div>
                    <p className="break-words">
                      Gửi <strong>thông báo trên web</strong>
                      {displayEmail ? (
                        <>
                          {" "}
                          và <strong>email Gmail</strong> tới{" "}
                          <span className="font-mono font-semibold">
                            {displayEmail}
                          </span>
                        </>
                      ) : (
                        " (tài khoản chưa lưu Gmail nên chỉ gửi thông báo trên web)"
                      )}
                      {unlockConfirmUser.role === "STUDENT"
                        ? ", đồng thời báo giảng viên phụ trách lớp"
                        : ""}
                      ; ghi đầy đủ vào <strong>Nhật ký Admin</strong>. Lớp học,
                      điểm số và lượt làm bài được giữ nguyên.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="cancel-unlock-user-btn"
                    onClick={() => setUnlockConfirmUser(null)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-unlock-user-btn"
                    disabled={busyUserId === unlockConfirmUser.id}
                    onClick={() => void handleConfirmUnlock(unlockConfirmUser)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Unlock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isEarlyUnlock ? "Mở khóa sớm" : "Mở khóa"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}
      </AnimatedModal>

      {/* Modal Khóa tài khoản theo thời gian hoặc vĩnh viễn */}
      <AnimatedModal
        open={Boolean(lockModalUser)}
        onClose={() => setLockModalUser(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-5 sm:p-6 border-red-200"
      >
        {lockModalUser &&
          (() => {
            const isChangingExistingLock = lockModalUser.status === "LOCKED";
            const parsedAmount = Math.floor(Number(lockModalDays));
            const maxByUnit =
              lockModalUnit === "MINUTES"
                ? 5256000
                : lockModalUnit === "HOURS"
                ? 87600
                : 3650;
            const unitLabelVi =
              lockModalUnit === "MINUTES"
                ? "phút"
                : lockModalUnit === "HOURS"
                ? "giờ"
                : "ngày";
            const unitMs =
              lockModalUnit === "MINUTES"
                ? 60 * 1000
                : lockModalUnit === "HOURS"
                ? 60 * 60 * 1000
                : 24 * 60 * 60 * 1000;
            const baseMs = lockPreviewBaseMs || 0;

            let predictedExpiryLabel = "—";
            let predictedDurationBadge = "";
            if (lockModalMode === "PERMANENT") {
              predictedExpiryLabel = "Khóa vĩnh viễn (không tự mở)";
              predictedDurationBadge = "VĨNH VIỄN";
            } else if (lockModalMode === "UNTIL") {
              const iso = parseVietnamDateTimeLocalToIso(lockModalUntil);
              predictedExpiryLabel = iso
                ? `${formatDateTimeParts(iso)?.full || "—"} (giờ Việt Nam)`
                : "Chưa chọn ngày giờ hợp lệ";
              predictedDurationBadge = "CHỌN NGÀY GIỜ";
            } else if (
              Number.isFinite(parsedAmount) &&
              parsedAmount >= 1 &&
              parsedAmount <= maxByUnit &&
              baseMs > 0
            ) {
              const targetIso = new Date(baseMs + parsedAmount * unitMs).toISOString();
              predictedExpiryLabel = `${
                formatDateTimeParts(targetIso)?.full || "—"
              } (giờ Việt Nam)`;
              predictedDurationBadge = `${parsedAmount} ${unitLabelVi.toUpperCase()}`;
            } else {
              predictedExpiryLabel = "Nhập số hợp lệ để xem hạn dự kiến";
              predictedDurationBadge = unitLabelVi.toUpperCase();
            }

            const oldLockStartLabel =
              formatDateTimeParts(lockModalUser.lockedAt)?.full || "Chưa ghi nhận";
            const oldLockExpiryLabel = lockModalUser.lockedUntil
              ? `${
                  formatDateTimeParts(lockModalUser.lockedUntil)?.full || "—"
                } (giờ Việt Nam)`
              : "Vĩnh viễn";

            return (
              <div data-testid="lock-modal" className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="flex items-center gap-2 text-base font-bold text-red-700">
                      <Lock className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {isChangingExistingLock
                          ? `Đổi thời hạn khóa: ${lockModalUser.username}`
                          : `Khóa tài khoản: ${lockModalUser.username}`}
                      </span>
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      Bấm Khóa là tài khoản bị đá khỏi mọi phiên cũ ngay; giữ nguyên
                      toàn bộ lớp, điểm và lượt làm bài.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng hộp khóa tài khoản"
                    onClick={() => setLockModalUser(null)}
                    className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="lock-mode-duration"
                    onClick={() => {
                      setLockPreviewBaseMs(getCurrentTimeMs());
                      setLockModalMode("DURATION");
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                      lockModalMode === "DURATION"
                        ? "border-red-500 bg-red-50 text-red-800"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Theo thời lượng
                  </button>
                  <button
                    type="button"
                    data-testid="lock-mode-until"
                    onClick={() => {
                      setLockPreviewBaseMs(getCurrentTimeMs());
                      setLockModalMode("UNTIL");
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                      lockModalMode === "UNTIL"
                        ? "border-red-500 bg-red-50 text-red-800"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Chọn ngày giờ
                  </button>
                  <button
                    type="button"
                    data-testid="lock-mode-permanent"
                    onClick={() => {
                      setLockPreviewBaseMs(getCurrentTimeMs());
                      setLockModalMode("PERMANENT");
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                      lockModalMode === "PERMANENT"
                        ? "border-red-500 bg-red-50 text-red-800"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Vĩnh viễn
                  </button>
                </div>

                {lockModalMode === "DURATION" && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "3 phút", unit: "MINUTES" as const, val: "3" },
                        { label: "15 phút", unit: "MINUTES" as const, val: "15" },
                        { label: "1 giờ", unit: "HOURS" as const, val: "1" },
                        { label: "6 giờ", unit: "HOURS" as const, val: "6" },
                        { label: "1 ngày", unit: "DAYS" as const, val: "1" },
                        { label: "3 ngày", unit: "DAYS" as const, val: "3" },
                        { label: "7 ngày", unit: "DAYS" as const, val: "7" },
                        { label: "30 ngày", unit: "DAYS" as const, val: "30" },
                      ].map((preset) => {
                        const active =
                          lockModalUnit === preset.unit &&
                          lockModalDays === preset.val;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setLockPreviewBaseMs(getCurrentTimeMs());
                              setLockModalUnit(preset.unit);
                              setLockModalDays(preset.val);
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              active
                                ? "border-red-500 bg-red-100 text-red-800"
                                : "border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        data-testid="lock-duration-amount-input"
                        min={1}
                        max={maxByUnit}
                        value={lockModalDays}
                        onChange={(e) => {
                          setLockPreviewBaseMs(getCurrentTimeMs());
                          setLockModalDays(e.target.value);
                        }}
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-red-500"
                        placeholder="Nhập thời lượng"
                      />
                      <select
                        aria-label="Đơn vị thời gian khóa"
                        data-testid="lock-duration-unit-select"
                        value={lockModalUnit}
                        onChange={(e) => {
                          setLockPreviewBaseMs(getCurrentTimeMs());
                          setLockModalUnit(
                            e.target.value as "MINUTES" | "HOURS" | "DAYS"
                          );
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-red-500"
                      >
                        <option value="MINUTES">Phút</option>
                        <option value="HOURS">Giờ</option>
                        <option value="DAYS">Ngày</option>
                      </select>
                    </div>
                  </div>
                )}

                {lockModalMode === "UNTIL" && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mở khóa tự động vào thời điểm (giờ Việt Nam)
                    </label>
                    <input
                      type="datetime-local"
                      data-testid="lock-until-datetime-input"
                      value={lockModalUntil}
                      onChange={(e) => {
                        setLockPreviewBaseMs(getCurrentTimeMs());
                        setLockModalUntil(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-red-500"
                    />
                  </div>
                )}

                {/* Hộp xem trước hạn cũ & hạn mới dự kiến — chống nhầm phút/giờ/ngày */}
                <div
                  data-testid="lock-preview-box"
                  className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 font-bold text-amber-900">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span>
                        {isChangingExistingLock
                          ? "So sánh hạn khóa cũ và hạn mới dự kiến"
                          : "Hạn khóa dự kiến"}
                      </span>
                    </span>
                    <span
                      data-testid="lock-preview-unit-badge"
                      className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-950"
                    >
                      {predictedDurationBadge}
                    </span>
                  </div>

                  {isChangingExistingLock && (
                    <div
                      data-testid="lock-preview-old-expiry"
                      className="rounded-lg border border-amber-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700"
                    >
                      <div>
                        <span className="font-semibold">Bắt đầu khóa cũ:</span>{" "}
                        <span className="font-mono">{oldLockStartLabel}</span>
                      </div>
                      <div>
                        <span className="font-semibold">Hạn khóa cũ:</span>{" "}
                        <strong className="font-mono text-slate-900">
                          {oldLockExpiryLabel}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div
                    data-testid="lock-preview-new-expiry"
                    className="rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-red-900"
                  >
                    <span className="font-semibold">
                      {isChangingExistingLock
                        ? "Hạn khóa mới dự kiến:"
                        : "Dự kiến tự mở lúc:"}
                    </span>{" "}
                    <strong className="font-mono text-red-700">
                      {predictedExpiryLabel}
                    </strong>
                  </div>
                </div>

                {lockModalUser.role === "ADMIN" && (
                  <div
                    data-testid="lock-admin-protection-box"
                    className="space-y-2 rounded-xl border-2 border-red-300 bg-red-50 p-3 text-xs text-red-900"
                  >
                    <div className="flex items-center gap-1.5 font-extrabold text-red-800">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>
                        {lockModalUser.isPrimaryAdmin
                          ? "Cảnh báo: Đây là tài khoản Admin chính!"
                          : "Cảnh báo: Đây là tài khoản Quản trị viên!"}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      Để tránh khóa nhầm, vui lòng tích xác nhận, nhập chính xác mã{" "}
                      <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-red-800">
                        {lockModalUser.username}
                      </code>{" "}
                      và ghi rõ lý do (tối thiểu 5 ký tự).
                    </p>
                    <label className="flex cursor-pointer items-start gap-2 text-[11px] font-semibold">
                      <input
                        type="checkbox"
                        data-testid="lock-admin-confirm-checkbox"
                        checked={lockConfirmAdminChecked}
                        onChange={(e) => setLockConfirmAdminChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-red-400 text-red-600"
                      />
                      <span>
                        Tôi xác nhận rõ muốn khóa tài khoản{" "}
                        {lockModalUser.isPrimaryAdmin ? "Admin chính" : "Admin"} này.
                      </span>
                    </label>
                    <input
                      type="text"
                      data-testid="lock-admin-confirm-username"
                      value={lockConfirmAdminUsername}
                      onChange={(e) => setLockConfirmAdminUsername(e.target.value)}
                      placeholder={`Nhập lại chính xác: ${lockModalUser.username}`}
                      className="w-full rounded-lg border border-red-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-red-600"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Lý do khóa{" "}
                    {lockModalUser.role === "ADMIN"
                      ? "(bắt buộc, tối thiểu 5 ký tự)"
                      : "(hiện khi đăng nhập, báo giảng viên & gửi Gmail)"}
                  </label>
                  <input
                    type="text"
                    data-testid="lock-reason-input"
                    maxLength={300}
                    value={lockModalReason}
                    onChange={(e) => setLockModalReason(e.target.value)}
                    placeholder="VD: Vi phạm quy chế kiểm tra..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-red-500"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setLockModalUser(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-lock-user-btn"
                    disabled={
                      busyUserId === lockModalUser.id ||
                      (lockModalUser.role === "ADMIN" &&
                        (!lockConfirmAdminChecked ||
                          lockConfirmAdminUsername.trim().toUpperCase() !==
                            lockModalUser.username.trim().toUpperCase() ||
                          lockModalReason.trim().length < 5))
                    }
                    onClick={() => void handleConfirmLock(lockModalUser)}
                    className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {lockModalMode === "PERMANENT"
                      ? isChangingExistingLock
                        ? "Đổi sang khóa vĩnh viễn"
                        : "Khóa vĩnh viễn"
                      : lockModalMode === "UNTIL"
                      ? isChangingExistingLock
                        ? "Đổi hạn đến ngày giờ đã chọn"
                        : "Khóa đến ngày giờ đã chọn"
                      : isChangingExistingLock
                      ? `Đổi hạn khóa → ${lockModalDays} ${unitLabelVi}`
                      : `Khóa ${lockModalDays} ${unitLabelVi}`}
                  </button>
                </div>
              </div>
            );
          })()}
      </AnimatedModal>

      {/* Modal Xác nhận hủy yêu cầu quên mật khẩu (kick khỏi lớp liên quan) */}
      <AnimatedModal
        open={Boolean(cancelResetConfirm)}
        onClose={() => setCancelResetConfirm(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-6 border-red-200"
      >
        {cancelResetConfirm && (
          <div data-testid="cancel-reset-modal" className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-red-700 flex items-center gap-2">
                <Ban className="h-4 w-4 shrink-0" />
                Hủy yêu cầu quên MK ({cancelResetConfirm.username})
              </h3>
              <button
                type="button"
                onClick={() => setCancelResetConfirm(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-700">
              Khi hủy yêu cầu quên mật khẩu này, hệ thống sẽ không cấp mật khẩu mới,
              không gửi Gmail và sẽ <strong>gỡ sinh viên khỏi lớp liên quan</strong>{" "}
              (chỉ thông báo trên web).
            </p>
            {(cancelResetConfirm.matchedUser?.enrollments?.length ?? 0) > 0 && (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-bold text-slate-700">
                  Chọn lớp sẽ gỡ sinh viên ra:
                </div>
                {cancelResetConfirm.matchedUser!.enrollments.map((enr) => {
                  const checked = cancelResetClassIds.includes(enr.class.id);
                  return (
                    <label
                      key={enr.class.id}
                      className="flex cursor-pointer items-center gap-2 text-xs text-slate-800"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCancelResetClassIds((prev) =>
                            prev.includes(enr.class.id)
                              ? prev.filter((id) => id !== enr.class.id)
                              : [...prev, enr.class.id]
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300 text-red-600"
                      />
                      <span>
                        <strong>{enr.class.code}</strong> — {enr.class.name}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelResetConfirm(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCancelResetRequest(
                    cancelResetConfirm,
                    cancelResetClassIds
                  )
                }
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Xác nhận hủy &amp; gỡ lớp
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(batchRejectModal)}
        onClose={() => setBatchRejectModal(null)}
        maxWidthClass="max-w-md"
      >
        {batchRejectModal && (
          <>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Từ chối {batchRejectModal.ids.length} yêu cầu chờ duyệt
              </h3>
              <button
                type="button"
                onClick={() => setBatchRejectModal(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Vui lòng nhập lý do từ chối để lưu nhật ký trước khi xóa các yêu cầu đã chọn.
            </p>
            <textarea
              rows={3}
              value={batchRejectModal.reason}
              onChange={(e) =>
                setBatchRejectModal({ ...batchRejectModal, reason: e.target.value })
              }
              placeholder="Ví dụ: Sai MSV, không thuộc danh sách lớp..."
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchRejectModal(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={batchPendingBusy}
                onClick={() => {
                  const reason = batchRejectModal.reason.trim();
                  if (reason.length < 3) {
                    showToast(
                      "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự).",
                      "err"
                    );
                    return;
                  }
                  void handleBatchPending("REJECT", batchRejectModal.ids, reason);
                }}
                className="whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {batchPendingBusy ? "Đang xử lý..." : "Xác nhận từ chối"}
              </button>
            </div>
          </>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(giftCoinsUser)}
        onClose={() => {
          if (busyUserId !== giftCoinsUser?.id) setGiftCoinsUser(null);
        }}
        maxWidthClass="max-w-md"
      >
        {giftCoinsUser && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGiftCoins(giftCoinsUser);
            }}
            className="space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Coins className="h-5 w-5 text-amber-600 shrink-0" />
                <span>Tặng Xu Chăm cho sinh viên</span>
              </h3>
              <button
                type="button"
                onClick={() => setGiftCoinsUser(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs space-y-1">
              <div className="font-bold text-slate-900">
                {masked
                  ? maskDisplayName(giftCoinsUser.fullName)
                  : giftCoinsUser.fullName}{" "}
                <span className="font-mono text-slate-600">
                  (
                  {masked
                    ? maskStudentCode(giftCoinsUser.username)
                    : giftCoinsUser.username}
                  )
                </span>
              </div>
              <div className="text-amber-900">
                Admin đã tặng trước đó:{" "}
                <strong>
                  {(giftCoinsUser.adminBonusCoins ?? 0).toLocaleString("vi-VN")}{" "}
                  Xu
                </strong>
                {(giftCoinsUser.premiumBonusCoins ?? 0) > 0 && (
                  <>
                    {" · "}Quà Premium:{" "}
                    <strong>
                      +
                      {giftCoinsUser.premiumBonusCoins!.toLocaleString("vi-VN")}{" "}
                      Xu
                    </strong>
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Số Xu Chăm muốn tặng (1 – 100.000 Xu) *
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {[100, 200, 500, 1000, 2000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGiftCoinsAmount(String(preset))}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                      Number(giftCoinsAmount) === preset
                        ? "border-amber-500 bg-amber-500 text-white"
                        : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    }`}
                  >
                    +{preset.toLocaleString("vi-VN")} Xu
                  </button>
                ))}
              </div>
              <input
                type="number"
                required
                min={1}
                max={100000}
                step={1}
                value={giftCoinsAmount}
                onChange={(e) => setGiftCoinsAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold text-slate-900 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Lý do / ghi chú (không bắt buộc)
              </label>
              <input
                type="text"
                maxLength={200}
                value={giftCoinsNote}
                onChange={(e) => setGiftCoinsNote(e.target.value)}
                placeholder="Ví dụ: Thưởng tích cực phát biểu, hỗ trợ lớp..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600"
              />
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500">
              Xu Chăm tặng chỉ dùng đổi phụ kiện trong Cửa hàng nhân vật, không
              cộng Điểm Chăm hay làm thay đổi thứ hạng Bảng Phong Thần.
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busyUserId === giftCoinsUser.id}
                onClick={() => setGiftCoinsUser(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyUserId === giftCoinsUser.id}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <Coins className="h-3.5 w-3.5" />
                <span>
                  {busyUserId === giftCoinsUser.id
                    ? "Đang tặng..."
                    : `Xác nhận tặng +${(
                        Math.floor(Number(giftCoinsAmount)) || 0
                      ).toLocaleString("vi-VN")} Xu`}
                </span>
              </button>
            </div>
          </form>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(editUser)}
        onClose={() => {
          if (!editSaving) setEditUser(null);
        }}
        maxWidthClass="max-w-2xl"
      >
        {editUser && (
          <form onSubmit={handleSaveEditUser} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Pencil className="h-4 w-4 text-blue-700 shrink-0" />
                  <span>Sửa thông tin tài khoản</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Đang chỉnh sửa:{" "}
                  <strong className="text-slate-700">
                    {masked
                      ? maskDisplayName(editUser.fullName)
                      : editUser.fullName}
                  </strong>{" "}
                  (
                  <span className="font-mono">
                    {masked
                      ? maskStudentCode(editUser.username)
                      : editUser.username}
                  </span>
                  )
                </p>
              </div>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditUser(null)}
                aria-label="Đóng khung sửa tài khoản"
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div className="max-h-[65dvh] space-y-4 overflow-y-auto overscroll-contain pr-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Họ và tên *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {editRole === "TEACHER"
                      ? "Mã giảng viên / Tên đăng nhập *"
                      : editRole === "ADMIN"
                      ? "Mã Admin / Tên đăng nhập *"
                      : "MSV / Tên đăng nhập *"}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={30}
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    placeholder={
                      editRole === "TEACHER"
                        ? "VD: GV01"
                        : editRole === "ADMIN"
                        ? "VD: ADMIN01"
                        : "VD: 23548xxxxx"
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gmail / Email (không bắt buộc)
                  </label>
                  <input
                    type="email"
                    maxLength={120}
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="VD: nguyenvana@gmail.com"
                    className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600"
                  />
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    Để trống nếu chưa có Gmail.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Số điện thoại / Zalo (không bắt buộc)
                  </label>
                  <input
                    type="tel"
                    maxLength={25}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="VD: 0356458178 (có thể bỏ trống)"
                    className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-blue-600"
                  />
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    Để trống nếu chưa có SĐT Zalo.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Ngành học
                  </label>
                  <AnimatedSelect
                    ariaLabel="Ngành học"
                    size="md"
                    value={editMajor}
                    onChange={setEditMajor}
                    placeholder="-- Chọn ngành học --"
                    fallbackLabel={editMajor || undefined}
                    options={[
                      { value: "", label: "Chưa chọn ngành học" },
                      ...FBU_MAJOR_OPTIONS.map((opt) => ({ value: opt, label: opt })),
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Vai trò
                  </label>
                  <AnimatedSelect<Role>
                    ariaLabel="Vai trò"
                    size="md"
                    value={editRole}
                    disabled={editUser.id === props.currentAdminId}
                    onChange={(v) => setEditRole(v)}
                    options={[
                      { value: "STUDENT", label: "Sinh viên" },
                      { value: "TEACHER", label: "Giảng viên" },
                      { value: "ADMIN", label: "Admin" },
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Trạng thái tài khoản
                  </label>
                  <AnimatedSelect<UserStatus>
                    ariaLabel="Trạng thái tài khoản"
                    size="md"
                    value={editStatus}
                    onChange={(v) => setEditStatus(v)}
                    options={[
                      { value: "ACTIVE", label: "Đang hoạt động" },
                      { value: "PENDING", label: "Chờ duyệt" },
                      {
                        value: "LOCKED",
                        label: "Đã khóa",
                        disabled: editUser.id === props.currentAdminId,
                      },
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Đặt mật khẩu mới (tùy chọn)
                  </label>
                  <div className="relative">
                    <input
                      type={editShowPassword ? "text" : "password"}
                      maxLength={80}
                      value={editCustomPassword}
                      onChange={(e) => setEditCustomPassword(e.target.value)}
                      placeholder="Để trống để giữ nguyên mật khẩu"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-9 text-sm text-slate-900 outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setEditShowPassword((v) => !v)}
                      aria-label={
                        editShowPassword ? "Ẩn mật khẩu mới" : "Hiện mật khẩu mới"
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {editShowPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    Để trống để giữ nguyên. Đặt mới sẽ đăng nhập thẳng vào web (không bắt buộc đổi mật khẩu).
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={editIsPremium}
                      onChange={(e) => setEditIsPremium(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-amber-600"
                    />
                    <span>Tài khoản Premium</span>
                  </label>

                  {editRole === "STUDENT" && (
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={editIsTestAccount}
                        onChange={(e) => setEditIsTestAccount(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-purple-600"
                      />
                      <span>Tài khoản test (Ẩn khỏi lớp &amp; Bảng Phong Thần)</span>
                    </label>
                  )}
                </div>

                {editIsPremium && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2 text-xs">
                    <span className="font-semibold text-amber-800">Thời hạn Premium:</span>
                    <select
                      value={editPremiumMode}
                      onChange={(e) =>
                        setEditPremiumMode(
                          e.target.value as "KEEP" | "DAYS" | "PERMANENT"
                        )
                      }
                      className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs outline-none"
                    >
                      <option value="KEEP">Giữ nguyên hạn cũ</option>
                      <option value="DAYS">Đặt theo số ngày</option>
                      <option value="PERMANENT">Vĩnh viễn</option>
                    </select>
                    {editPremiumMode === "DAYS" && (
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={editPremiumDays}
                        onChange={(e) => setEditPremiumDays(e.target.value)}
                        className="w-24 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs outline-none"
                        placeholder="Số ngày"
                      />
                    )}
                    <span className="w-full text-[11px] text-slate-500">
                      {editPremiumMode === "PERMANENT"
                        ? "Premium vĩnh viễn tặng +1.000 Xu Chăm (1 lần duy nhất)."
                        : editPremiumMode === "DAYS"
                        ? "Premium theo ngày không tặng kèm Xu."
                        : "Giữ nguyên thời hạn Premium hiện tại."}
                    </span>
                  </div>
                )}

                {editUser.status === "LOCKED" && editStatus === "ACTIVE" && (
                  <div className="space-y-2 border-t border-emerald-200 pt-2.5 text-xs text-emerald-950">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <Unlock className="h-4 w-4 shrink-0" />
                      <span>Xác nhận mở khóa tài khoản đang bị khóa</span>
                    </div>
                    <div className="rounded-lg border border-emerald-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
                      <div>
                        <strong>Bắt đầu khóa:</strong>{" "}
                        {formatDateTimeParts(editUser.lockedAt)?.full || "Chưa ghi nhận"}
                      </div>
                      <div>
                        <strong>Hạn khóa cũ:</strong>{" "}
                        {editUser.lockedUntil
                          ? `${formatDateTimeParts(editUser.lockedUntil)?.full || "—"} (giờ Việt Nam)`
                          : "Vĩnh viễn"}
                      </div>
                      <div>
                        <strong>Lý do khóa:</strong>{" "}
                        {editUser.lockReason?.trim() || "Không ghi lý do"}
                      </div>
                    </div>
                    <label className="flex cursor-pointer items-start gap-2 text-[11px] font-semibold">
                      <input
                        type="checkbox"
                        checked={editConfirmUnlockChecked}
                        onChange={(e) =>
                          setEditConfirmUnlockChecked(e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-emerald-400 text-emerald-600"
                      />
                      <span>
                        Tôi xác nhận muốn mở khóa tài khoản này (hệ thống sẽ gửi
                        thông báo web/Gmail và ghi Nhật ký Admin).
                      </span>
                    </label>
                  </div>
                )}

                {editStatus === "LOCKED" &&
                  (() => {
                    const editAmt = Math.floor(Number(editLockDays));
                    const editUnitMs =
                      editLockMode === "MINUTES"
                        ? 60 * 1000
                        : editLockMode === "HOURS"
                        ? 60 * 60 * 1000
                        : 24 * 60 * 60 * 1000;
                    const editOldExpiry =
                      editUser.status === "LOCKED"
                        ? editUser.lockedUntil
                          ? `${formatDateTimeParts(editUser.lockedUntil)?.full || "—"} (giờ VN)`
                          : "Vĩnh viễn"
                        : null;
                    const editNewExpiry =
                      editLockMode === "KEEP"
                        ? editOldExpiry || "Vĩnh viễn (nếu chưa đặt thời hạn)"
                        : editLockMode === "PERMANENT"
                        ? "Vĩnh viễn (không tự mở)"
                        : Number.isFinite(editAmt) &&
                          editAmt >= 1 &&
                          editPreviewBaseMs > 0
                        ? `${
                            formatDateTimeParts(
                              new Date(
                                editPreviewBaseMs + editAmt * editUnitMs
                              ).toISOString()
                            )?.full || "—"
                          } (giờ VN)`
                        : "Nhập số hợp lệ";
                    return (
                      <div className="space-y-2 border-t border-slate-200/70 pt-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-red-800">
                            Thời hạn khóa:
                          </span>
                          <select
                            value={editLockMode}
                            onChange={(e) => {
                              setEditPreviewBaseMs(getCurrentTimeMs());
                              setEditLockMode(
                                e.target.value as
                                  | "KEEP"
                                  | "MINUTES"
                                  | "HOURS"
                                  | "DAYS"
                                  | "PERMANENT"
                              );
                            }}
                            className="rounded-lg border border-red-300 bg-white px-2 py-1 text-xs outline-none"
                          >
                            <option value="KEEP">Giữ nguyên hạn cũ</option>
                            <option value="MINUTES">Khóa theo số phút</option>
                            <option value="HOURS">Khóa theo số giờ</option>
                            <option value="DAYS">Khóa theo số ngày</option>
                            <option value="PERMANENT">Khóa vĩnh viễn</option>
                          </select>
                          {(editLockMode === "MINUTES" ||
                            editLockMode === "HOURS" ||
                            editLockMode === "DAYS") && (
                            <input
                              type="number"
                              min={1}
                              max={
                                editLockMode === "MINUTES"
                                  ? 5256000
                                  : editLockMode === "HOURS"
                                  ? 87600
                                  : 3650
                              }
                              value={editLockDays}
                              onChange={(e) => {
                                setEditPreviewBaseMs(getCurrentTimeMs());
                                setEditLockDays(e.target.value);
                              }}
                              className="w-20 rounded-lg border border-red-300 bg-white px-2 py-1 text-xs outline-none"
                              placeholder={
                                editLockMode === "MINUTES"
                                  ? "Phút"
                                  : editLockMode === "HOURS"
                                  ? "Giờ"
                                  : "Ngày"
                              }
                            />
                          )}
                          <input
                            type="text"
                            maxLength={300}
                            value={editLockReason}
                            onChange={(e) => setEditLockReason(e.target.value)}
                            placeholder="Lý do khóa..."
                            className="min-w-[160px] flex-1 rounded-lg border border-red-300 bg-white px-2 py-1 text-xs outline-none"
                          />
                        </div>
                        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-950">
                          {editOldExpiry && (
                            <div>
                              <strong>Hạn cũ:</strong>{" "}
                              <span className="font-mono">{editOldExpiry}</span>
                            </div>
                          )}
                          <div>
                            <strong>Hạn mới dự kiến:</strong>{" "}
                            <span className="font-mono font-bold text-red-700">
                              {editNewExpiry}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                {editUser.role === "ADMIN" &&
                  editUser.id !== props.currentAdminId &&
                  (editStatus === "LOCKED" || editRole !== "ADMIN") && (
                    <div className="space-y-2 border-t border-red-200 pt-2.5 text-xs text-red-900">
                      <div className="flex items-center gap-1.5 font-bold text-red-800">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>
                          Xác nhận rõ thao tác trên tài khoản{" "}
                          {editUser.isPrimaryAdmin ? "Admin chính" : "Quản trị viên"}
                        </span>
                      </div>
                      <label className="flex cursor-pointer items-start gap-2 text-[11px] font-semibold">
                        <input
                          type="checkbox"
                          checked={editConfirmAdminChecked}
                          onChange={(e) => setEditConfirmAdminChecked(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-red-400 text-red-600"
                        />
                        <span>
                          Tôi xác nhận rõ muốn khóa / đổi vai trò tài khoản Admin này.
                        </span>
                      </label>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={editConfirmAdminUsername}
                          onChange={(e) => setEditConfirmAdminUsername(e.target.value)}
                          placeholder={`Nhập chính xác: ${editUser.username}`}
                          className="rounded-lg border border-red-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-red-600"
                        />
                        <input
                          type="text"
                          maxLength={300}
                          value={editConfirmAdminReason}
                          onChange={(e) => setEditConfirmAdminReason(e.target.value)}
                          placeholder="Lý do xác nhận (tối thiểu 5 ký tự)..."
                          className="rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-red-600"
                        />
                      </div>
                    </div>
                  )}
              </div>

              {editRole === "STUDENT" && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Lớp học phần đang học
                    </label>
                    <span className="text-[11px] font-semibold text-blue-700">
                      Đã chọn {editClassIds.length} lớp
                    </span>
                  </div>
                  {props.classes.length === 0 ? (
                    <p className="text-xs text-slate-500">Chưa có lớp học phần nào.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {props.classes.map((cls) => {
                        const checked = editClassIds.includes(cls.id);
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() => toggleEditClass(cls.id)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                              checked
                                ? "border-blue-500 bg-blue-50 text-blue-900 font-semibold"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate">
                              <strong className="font-mono">{cls.code}</strong> —{" "}
                              {formatClassDisplayName(cls.name, cls.code)}
                            </span>
                            {checked && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditUser(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {editSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Lưu thay đổi</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </AnimatedModal>

      {openActionMenu &&
        typeof document !== "undefined" &&
        (() => {
          const menuUser = users.find((item) => item.id === openActionMenu.userId);
          if (!menuUser) return null;
          const isBusy = busyUserId === menuUser.id;
          const menuStyle: React.CSSProperties =
            openActionMenu.placement === "bottom"
              ? { top: openActionMenu.top, left: openActionMenu.left }
              : {
                  bottom: window.innerHeight - openActionMenu.top,
                  left: openActionMenu.left,
                };
          const menuItemCls =
            "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50";

          return createPortal(
            <div
              role="menu"
              data-user-action-menu="true"
              data-testid="user-action-menu"
              style={menuStyle}
              className="fbu-popover fixed z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
            >
              {menuUser.status === "PENDING" ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => {
                      setOpenActionMenu(null);
                      openEditUserModal(menuUser);
                    }}
                    className={menuItemCls}
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                    <span>Sửa thông tin</span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => {
                      setOpenActionMenu(null);
                      void handleRejectPendingUser(menuUser);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Từ chối yêu cầu</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => {
                      setOpenActionMenu(null);
                      openPremiumModal(menuUser);
                    }}
                    className={menuItemCls}
                  >
                    <Crown
                      className={`h-3.5 w-3.5 shrink-0 ${
                        menuUser.isPremium ? "text-amber-600" : "text-slate-500"
                      }`}
                    />
                    <span>
                      {menuUser.isPremium
                        ? "Gia hạn / Đổi gói Premium"
                        : "Tặng Premium"}
                    </span>
                  </button>

                  {menuUser.role === "STUDENT" && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isBusy}
                      onClick={() => {
                        setOpenActionMenu(null);
                        setGiftCoinsUser(menuUser);
                        setGiftCoinsAmount("500");
                        setGiftCoinsNote("");
                      }}
                      className={menuItemCls}
                    >
                      <Coins className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span className="flex-1">Tặng Xu Chăm</span>
                      {(menuUser.adminBonusCoins ?? 0) > 0 && (
                        <span className="text-[10px] font-semibold tabular-nums text-amber-700">
                          +{(menuUser.adminBonusCoins ?? 0).toLocaleString("vi-VN")}
                        </span>
                      )}
                    </button>
                  )}

                  {menuUser.role === "STUDENT" && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isBusy}
                      onClick={() => {
                        setOpenActionMenu(null);
                        void handleToggleTestAccount(menuUser);
                      }}
                      className={menuItemCls}
                    >
                      {menuUser.isTestAccount ? (
                        <>
                          <Eye className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>Hiện lại (SV thật)</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5 shrink-0 text-purple-600" />
                          <span>Ẩn khỏi lớp (TK test)</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => {
                      setOpenActionMenu(null);
                      setResetConfirmRequestId(null);
                      setResetConfirmUser(menuUser);
                    }}
                    className={menuItemCls}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span>Đặt lại mật khẩu</span>
                  </button>

                  {menuUser.id === props.currentAdminId ? (
                    <div
                      data-testid="self-admin-protected-notice"
                      className="mt-1 flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-[11px] font-medium text-blue-800"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Tài khoản của bạn (không thể tự khóa/xóa)</span>
                    </div>
                  ) : (
                    <>
                      {menuUser.status === "LOCKED" ? (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            data-testid="menu-unlock-user-btn"
                            disabled={isBusy}
                            onClick={() => {
                              setOpenActionMenu(null);
                              handleToggleLock(menuUser);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                          >
                            <Unlock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {menuUser.lockedUntil && !menuUser.isLockExpired
                                ? "Mở khóa sớm"
                                : "Mở khóa tài khoản"}
                            </span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            data-testid="menu-change-lock-btn"
                            disabled={isBusy}
                            onClick={() => {
                              setOpenActionMenu(null);
                              openLockModal(menuUser);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>Đổi thời hạn khóa</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="menu-lock-user-btn"
                          disabled={isBusy}
                          onClick={() => {
                            setOpenActionMenu(null);
                            openLockModal(menuUser);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
                        >
                          <Lock className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {menuUser.isPrimaryAdmin
                              ? "Khóa tài khoản (Admin chính)"
                              : "Khóa tài khoản"}
                          </span>
                        </button>
                      )}

                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-trash-user-btn"
                        disabled={isBusy}
                        onClick={() => {
                          setOpenActionMenu(null);
                          openDeleteModal(menuUser);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {menuUser.isPrimaryAdmin
                            ? "Xóa vào thùng rác (Admin chính)"
                            : "Xóa vào thùng rác (30 ngày)"}
                        </span>
                      </button>
                    </>
                  )}
                </>
              )}
            </div>,
            document.body
          );
        })()}
    </PageFadeIn>
  );
}
