"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Role, UserStatus } from "@prisma/client";
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Download,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  CONFLICT_ROLE_LABELS,
  FBU_MAJOR_OPTIONS,
  type AdminCreateConflictItem,
} from "@/lib/admin-user-shared";
import { AnimatedModal, PageFadeIn, StaggerRow } from "./MotionPrimitives";
import { PaginationBar } from "./PaginationBar";
import { useToast } from "./ToastProvider";
import { sanitizeExcelCell } from "@/lib/excel-safe";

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
  premiumBonusCoins?: number;
  adminBonusCoins?: number;
  isTestAccount?: boolean;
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

export interface PasswordResetRequestLog {
  id: string;
  userId: string | null;
  username: string;
  detail: string;
  createdAt: string;
  matchedUser?: AdminUserRow | null;
}

export function AdminUsersClient(props: {
  initialUsers: AdminUserRow[];
  pendingUsers: AdminUserRow[];
  classes: AdminClassOption[];
  currentAdminId?: string;
  initialRoleFilter?: string;
  initialStatusFilter?: string;
  initialSearch?: string;
  page: number;
  totalPages: number;
  totalUsersCount: number;
  pageSize: number;
  recentResetRequests?: PasswordResetRequestLog[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [search, setSearch] = useState(props.initialSearch || "");
  const [roleFilter, setRoleFilter] = useState<string>(
    props.initialRoleFilter || ""
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    props.initialStatusFilter || ""
  );
  const [overrideData, setOverrideData] = useState<{
    key: string;
    users: AdminUserRow[];
    pendingUsers: AdminUserRow[];
    totalCount: number;
    totalPages: number;
  } | null>(null);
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
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<AdminUserRow | null>(
    null
  );
  const [giftCoinsUser, setGiftCoinsUser] = useState<AdminUserRow | null>(null);
  const [giftCoinsAmount, setGiftCoinsAmount] = useState("500");
  const [giftCoinsNote, setGiftCoinsNote] = useState("");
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

  const propsKey = `${props.page}::${props.totalUsersCount}::${
    props.initialSearch || ""
  }::${props.initialRoleFilter || ""}::${props.initialStatusFilter || ""}::${
    props.pendingUsers.length
  }`;

  function buildUsersUrl(next: {
    page?: number;
    role?: string;
    status?: string;
    q?: string;
  }) {
    const sp = new URLSearchParams();
    const qVal = (next.q ?? search).trim();
    const rVal = (next.role ?? roleFilter).trim();
    const sVal = (next.status ?? statusFilter).trim();
    const pVal = next.page ?? 1;
    if (rVal) sp.set("role", rVal);
    if (sVal) sp.set("status", sVal);
    if (qVal) sp.set("q", qVal);
    if (pVal > 1) sp.set("page", String(pVal));
    const qs = sp.toString();
    return qs ? `/admin/users?${qs}` : "/admin/users";
  }

  function navigateUsers(next: {
    page?: number;
    role?: string;
    status?: string;
    q?: string;
  }) {
    router.push(buildUsersUrl(next));
  }

  useEffect(() => {
    if (search.trim() === (props.initialSearch || "")) return;
    const t = window.setTimeout(() => {
      navigateUsers({
        page: 1,
        q: search,
        role: roleFilter,
        status: statusFilter,
      });
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function refreshUsers() {
    const sp = new URLSearchParams();
    sp.set("page", String(props.page));
    sp.set("pageSize", String(props.pageSize));
    if (props.initialRoleFilter) sp.set("role", props.initialRoleFilter);
    if (props.initialStatusFilter) sp.set("status", props.initialStatusFilter);
    if (props.initialSearch) sp.set("q", props.initialSearch);
    const res = await fetch(`/api/admin/users?${sp.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      setOverrideData({
        key: propsKey,
        users: data.users,
        pendingUsers: data.pendingUsers,
        totalCount: data.totalCount,
        totalPages: data.totalPages,
      });
      router.refresh();
    }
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
      const okMsg = `Đã duyệt tài khoản ${user.username} (${user.fullName}). Học sinh có thể đăng nhập ngay bây giờ.`;
      setBanner({
        type: "ok",
        text: okMsg,
      });
      showToast(`Đã duyệt tài khoản ${user.username}.`, "ok");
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
      await refreshUsers();
    });
  }

  async function handleToggleLock(user: AdminUserRow) {
    await runUserAction(user.id, async () => {
      const nextStatus = user.status === "ACTIVE" ? "LOCKED" : "ACTIVE";
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể cập nhật trạng thái.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const okMsg =
        nextStatus === "LOCKED"
          ? `Đã khóa tài khoản ${user.username}.`
          : `Đã mở khóa tài khoản ${user.username}.`;
      setBanner({
        type: "ok",
        text: okMsg,
      });
      showToast(okMsg, "ok");
      await refreshUsers();
    });
  }

  async function handleTogglePremium(user: AdminUserRow) {
    await runUserAction(user.id, async () => {
      const nextVal = !user.isPremium;
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPremium: nextVal }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể đổi trạng thái Premium.";
        showToast(msg, "err");
        return;
      }
      showToast(
        nextVal
          ? data.premiumBonusGranted
            ? `Đã bật nhãn Premium cho ${user.username} và tặng ngay +1.000 Xu Chăm!`
            : `Đã bật nhãn Premium cho ${user.username} (đã nhận quà 1.000 Xu trước đó).`
          : `Đã chuyển ${user.username} về tài khoản thường.`,
        "ok"
      );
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

  async function handleResetPassword(user: AdminUserRow) {
    setResetConfirmUser(null);
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetToDefaultPassword: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể đặt lại mật khẩu.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const emailNote = data.emailSent
        ? ` Đã tự động gửi mật khẩu tạm tới Gmail ${data.emailTargetMasked || "đã lưu"}.`
        : data.emailTargetMasked
        ? ` Cảnh báo: Gửi tự động tới Gmail ${data.emailTargetMasked} chưa thành công, vui lòng gửi tay cho người dùng.`
        : " Tài khoản chưa lưu Gmail trong hồ sơ nên hệ thống chưa gửi email tự động — vui lòng nhắn trực tiếp cho người dùng.";
      setBanner({
        type: "ok",
        text: `Đã cấp mật khẩu tạm mới cho ${user.username} (${user.fullName}): ${data.resetPassword} — người dùng bắt buộc phải đổi mật khẩu này ở lần đăng nhập kế tiếp.${emailNote}`,
      });
      showToast(
        data.emailSent
          ? `Mật khẩu tạm của ${user.username}: ${data.resetPassword} (đã gửi Gmail)`
          : `Mật khẩu tạm của ${user.username}: ${data.resetPassword}`,
        "ok"
      );
      await refreshUsers();
    });
  }

  async function handleDeleteUser(user: AdminUserRow) {
    setDeleteConfirmUser(null);
    await runUserAction(user.id, async () => {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Không thể xóa tài khoản.";
        setBanner({ type: "err", text: msg });
        showToast(msg, "err");
        return;
      }
      const okMsg =
        data.message || `Đã xóa tài khoản ${user.username} thành công.`;
      setBanner({ type: "ok", text: okMsg });
      showToast(okMsg, "ok");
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
      "\uFEFFHọ tên,Tên đăng nhập (MSSV),Gmail,Ngành học,Mật khẩu tạm (bắt buộc đổi),Lớp,Vai trò,Trạng thái gửi Gmail",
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

  const activeOverride =
    overrideData && overrideData.key === propsKey ? overrideData : null;
  const users = activeOverride ? activeOverride.users : props.initialUsers;
  const pendingUsers = activeOverride
    ? activeOverride.pendingUsers
    : props.pendingUsers;
  const displayedTotalCount = activeOverride
    ? activeOverride.totalCount
    : props.totalUsersCount;
  const displayedTotalPages = activeOverride
    ? activeOverride.totalPages
    : props.totalPages;
  const safeUserPage = Math.min(Math.max(1, props.page), displayedTotalPages);

  return (
    <PageFadeIn className="space-y-6">
      {props.recentResetRequests && props.recentResetRequests.length > 0 && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-blue-950">
              <KeyRound className="h-4 w-4 text-blue-700" />
              <h2 className="text-sm font-bold">
                Yêu cầu quên mật khẩu gần đây ({props.recentResetRequests.length})
              </h2>
            </div>
            <span className="text-xs text-blue-800">
              Kiểm tra mã đăng nhập và bấm Sinh mật khẩu tạm ngẫu nhiên nếu hợp lệ.
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {props.recentResetRequests.map((reqLog) => {
              const matchedUser =
                reqLog.matchedUser ||
                (reqLog.userId
                  ? users.find((u) => u.id === reqLog.userId)
                  : users.find((u) => u.username === reqLog.username));
              return (
                <div
                  key={reqLog.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">
                      {reqLog.username}
                    </span>
                    <span className="mx-2 text-slate-300">|</span>
                    <span className="text-slate-700">{reqLog.detail}</span>
                    <span className="ml-2 text-slate-400">
                      (
                      {new Date(reqLog.createdAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                      )
                    </span>
                  </div>
                  {matchedUser && (
                    <button
                      type="button"
                      disabled={busyUserId === matchedUser.id}
                      onClick={() => setResetConfirmUser(matchedUser)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Cấp mật khẩu tạm</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {pendingUsers.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-amber-950">
              <Clock className="h-5 w-5 text-amber-700" />
              <h2 className="text-base font-bold">
                Yêu cầu đăng ký đang chờ duyệt ({pendingUsers.length})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedPendingIds.length > 0 && (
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
              <span className="text-xs text-amber-800">
                Sinh viên chỉ đăng nhập và làm bài được sau khi bấm Duyệt.
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-amber-200 bg-white">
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
                  <th className="px-4 py-2.5 whitespace-nowrap">MSSV</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Họ tên</th>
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
                    className="transition-colors duration-150 hover:bg-amber-50/50"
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
                      {pu.username}
                    </td>
                    <td className="px-4 py-2.5 text-sm font-medium text-slate-800 whitespace-nowrap">
                      {pu.fullName}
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
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Vào lớp ngay · Không chờ duyệt
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Hệ thống tự kiểm tra trùng MSSV/Tên ĐN, SĐT, Gmail trước khi tạo; tự sinh mật khẩu tạm để copy và gửi tự động qua Gmail (nếu có), bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.
          </p>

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
                  placeholder="Ví dụ: Nguyễn Văn An"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {role === "TEACHER"
                    ? "Mã giảng viên / Tên đăng nhập *"
                    : "Mã sinh viên / Tên đăng nhập *"}
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={role === "TEACHER" ? "Ví dụ: GVNGUYENVANA" : "Ví dụ: 2454800001"}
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
                    placeholder="Ví dụ: 0912345678"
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
                    placeholder="Ví dụ: sinhvien@gmail.com"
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
                <input
                  type="text"
                  list="fbu-major-suggestions"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="Chọn hoặc nhập ngành học (VD: Công nghệ thông tin, Tài chính - Ngân hàng...)"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
                <datalist id="fbu-major-suggestions">
                  {FBU_MAJOR_OPTIONS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {FBU_MAJOR_OPTIONS.slice(0, 5).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMajor(m)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                        major.trim() === m
                          ? "border-blue-600 bg-blue-50 text-blue-700 font-bold"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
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
                            {cls.code} — {cls.name}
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
                    <div className="max-h-44 overflow-y-auto grid gap-1.5 sm:grid-cols-2 pr-0.5">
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
                              className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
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
                                  — {cls.name}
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
                      placeholder="Nhập mã lớp mới nếu chưa có trong danh sách (VD: DTA204901)"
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
                          <span className="font-semibold">{c.message}</span>
                          <span className="ml-1 text-[11px] text-red-700">
                            ({CONFLICT_ROLE_LABELS[c.conflictUser.role]} ·{" "}
                            {c.conflictUser.email || "Chưa có Gmail"} ·{" "}
                            {c.conflictUser.phone || "Chưa có SĐT"})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <span>Đang kiểm tra trùng MSSV / Gmail / Số điện thoại...</span>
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
                  <strong>{createdSingleInfo.fullName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Vai trò:</span>{" "}
                  <strong>{ROLE_LABEL[createdSingleInfo.role]}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Tên đăng nhập:</span>{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-blue-800">
                    {createdSingleInfo.username}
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
                    <strong>{createdSingleInfo.phone}</strong>
                  </div>
                )}
                {createdSingleInfo.email && (
                  <div>
                    <span className="text-slate-500">Gmail:</span>{" "}
                    <strong className="break-all">{createdSingleInfo.email}</strong>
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
                      Đã gửi Gmail tới {createdSingleInfo.emailTarget}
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
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900">
              <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
              <h2 className="text-base font-bold">
                Cách 2: Nhập hàng loạt từ Excel / CSV
              </h2>
            </div>
            <div className="flex gap-2">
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

          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Cột chuẩn: <strong>Họ tên</strong>, <strong>MSSV</strong>,{" "}
            <strong>Gmail</strong>, <strong>Ngành học</strong>,{" "}
            <strong>Lớp tiếng Anh muốn chọn</strong>, <strong>Vai trò</strong>.
            Có thể ghi tên lớp tiếng Việt như <em>Tiếng Anh 1..3</em>,{" "}
            <em>Tiếng Anh chuyên ngành 1..2</em>,{" "}
            <em>Tiếng Anh chuyên ngành CNTT</em> (tự khớp{" "}
            <span className="font-mono">TA1..TA3, CN01, CN02, CN-CNTT1</span>), chọn
            nhiều lớp ngăn cách bằng dấu phẩy. Hệ thống tự tạo tên đăng nhập = MSSV,
            sinh mật khẩu tạm và tự gửi qua Gmail.
          </p>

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
                        <th className="px-2.5 py-1.5 whitespace-nowrap">MSSV</th>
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
                            {acc.username}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {acc.fullName}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {acc.email || "—"}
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
                        Dòng {err.row}: {err.reason}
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
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Danh sách tài khoản ({displayedTotalCount})
          </h2>

          <div className="flex flex-wrap gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                navigateUsers({
                  page: 1,
                  q: search,
                  role: roleFilter,
                  status: statusFilter,
                });
              }}
              className="relative w-full sm:w-auto"
            >
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, MSSV, SĐT, Gmail, ngành, lớp..."
                className="w-full sm:w-64 rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </form>

            <select
              value={roleFilter}
              onChange={(e) => {
                const v = e.target.value;
                setRoleFilter(v);
                navigateUsers({ page: 1, role: v, status: statusFilter, q: search });
              }}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            >
              <option value="">Tất cả vai trò</option>
              <option value="STUDENT">Học sinh</option>
              <option value="TEACHER">Giáo viên</option>
              <option value="ADMIN">Admin</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                const v = e.target.value;
                setStatusFilter(v);
                navigateUsers({ page: 1, role: roleFilter, status: v, q: search });
              }}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-blue-600"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="PENDING">Chờ duyệt</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="LOCKED">Đã khóa</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[1220px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4 whitespace-nowrap">STT</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">MSSV / Tên ĐN</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Họ tên</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">SĐT / Gmail / Ngành</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Vai trò</th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Lớp</th>
                <th
                  className="py-2.5 pr-4 whitespace-nowrap"
                  title="Thời gian học sinh đăng ký xin vào web hoặc tài khoản được tạo"
                >
                  Xin vào web
                </th>
                <th
                  className="py-2.5 pr-4 whitespace-nowrap"
                  title="Thời gian tài khoản được Admin hoặc Giáo viên duyệt vào web"
                >
                  Thời gian duyệt
                </th>
                <th className="py-2.5 pr-4 whitespace-nowrap">Trạng thái</th>
                <th className="py-2.5 pl-4 text-center whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-sm text-slate-500">
                    Không có tài khoản nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                users.map((u, idx) => {
                const requestedParts = formatDateTimeParts(u.createdAt);
                const approvedParts =
                  u.status !== "PENDING"
                    ? formatDateTimeParts(u.approvedAt)
                    : null;
                const classLabels = Array.from(
                  new Set([
                    ...u.enrollments.map(formatEnrollmentLabel),
                    ...(u.managedClasses ?? []).map((mc) => `${mc.code} (GV)`),
                  ])
                );
                return (
                <StaggerRow
                  key={u.id}
                  index={idx}
                  className="transition-colors duration-150 hover:bg-blue-50/40"
                >
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-500 whitespace-nowrap">
                    {(safeUserPage - 1) * props.pageSize + idx + 1}
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {u.username}
                  </td>
                  <td className="py-3 pr-4 text-sm text-slate-800 whitespace-nowrap">
                    {u.fullName}
                    {u.isTestAccount && (
                      <span className="ml-2 inline-block whitespace-nowrap rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800">
                        Ẩn lớp (Test)
                      </span>
                    )}
                    {u.isDefaultPassword && (
                      <span className="ml-2 inline-block whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        MK mặc định
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600 max-w-[220px]">
                    {u.phone || u.email || u.major ? (
                      <div className="space-y-0.5 leading-snug">
                        {u.phone && (
                          <div className="font-mono text-[11px] font-semibold text-slate-800">
                            {u.phone}
                          </div>
                        )}
                        {u.email && (
                          <div className="truncate text-[11px] text-slate-600" title={u.email}>
                            {u.email}
                          </div>
                        )}
                        {u.major && (
                          <div className="truncate text-[11px] font-medium text-blue-700" title={u.major}>
                            {u.major}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {ROLE_LABEL[u.role]}
                  </td>
                  <td className="py-3 pr-4 max-w-[180px] truncate text-xs text-slate-600 whitespace-nowrap" title={classLabels.join(", ")}>
                    {classLabels.length > 0 ? classLabels.join(", ") : "—"}
                  </td>
                  <td
                    className="py-3 pr-4 whitespace-nowrap"
                    title={requestedParts?.full || undefined}
                  >
                    {requestedParts ? (
                      <div className="leading-tight">
                        <div className="text-xs font-medium text-slate-800">
                          {requestedParts.date}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {requestedParts.time}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td
                    className="py-3 pr-4 whitespace-nowrap"
                    title={approvedParts?.full || "Chưa được duyệt"}
                  >
                    {approvedParts ? (
                      <div className="leading-tight">
                        <div className="text-xs font-medium text-emerald-700">
                          {approvedParts.date}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {approvedParts.time}
                        </div>
                      </div>
                    ) : (
                      <span className="inline-flex whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Chưa duyệt
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    {u.status === "ACTIVE" ? (
                      <span className="inline-flex whitespace-nowrap items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        Hoạt động
                      </span>
                    ) : u.status === "PENDING" ? (
                      <span className="inline-flex whitespace-nowrap items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        Chờ duyệt
                      </span>
                    ) : (
                      <span className="inline-flex whitespace-nowrap items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                        Đã khóa
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-center whitespace-nowrap">
                    <div className="inline-flex items-center justify-center gap-1.5">
                      {u.status === "PENDING" ? (
                        <>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => handleApproveUser(u)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.97] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{busyUserId === u.id ? "Đang xử lý..." : "Duyệt"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => handleRejectPendingUser(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Từ chối</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleTogglePremium(u)}
                            title="Gắn / gỡ quyền Premium (SV thường: 5 lượt/ngày/bài; SV Premium: 20 lượt/ngày/bài; GV Premium: không giới hạn upload/ngày)"
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-[0.97] disabled:opacity-50 ${
                              u.isPremium
                                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : "border-slate-200 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            <span>{u.isPremium ? "★ Premium" : "☆ Free"}</span>
                          </button>

                          {u.role === "STUDENT" && (
                            <button
                              type="button"
                              disabled={busyUserId === u.id}
                              onClick={() => {
                                setGiftCoinsUser(u);
                                setGiftCoinsAmount("500");
                                setGiftCoinsNote("");
                              }}
                              title={`Tặng Xu Chăm cho sinh viên (đã tặng: ${(
                                u.adminBonusCoins ?? 0
                              ).toLocaleString("vi-VN")} Xu)`}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50/70 px-2.5 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 active:scale-[0.97] disabled:opacity-50"
                            >
                              <Coins className="h-3.5 w-3.5" />
                              <span>Tặng Xu</span>
                            </button>
                          )}

                          {u.role === "STUDENT" && (
                            <button
                              type="button"
                              disabled={busyUserId === u.id}
                              onClick={() => void handleToggleTestAccount(u)}
                              title="Ẩn / hiện tài khoản test khỏi danh sách lớp, bảng điểm, tổng kết và Bảng Phong Thần"
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-[0.97] disabled:opacity-50 ${
                                u.isTestAccount
                                  ? "border-purple-300 bg-purple-50 text-purple-800 hover:bg-purple-100"
                                  : "border-slate-200 text-slate-600 hover:bg-slate-100"
                              }`}
                            >
                              <span>{u.isTestAccount ? "Ẩn lớp" : "HS thật"}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => setResetConfirmUser(u)}
                            title="Sinh mật khẩu tạm ngẫu nhiên và bắt buộc đổi ở lần đăng nhập tới"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 active:scale-[0.97] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{busyUserId === u.id ? "Đang xử lý..." : "Đặt lại MK"}</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => handleToggleLock(u)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-[0.97] disabled:opacity-50 ${
                              u.status === "ACTIVE"
                                ? "border-red-200 text-red-700 hover:bg-red-50"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {u.status === "ACTIVE" ? (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                <span>Khóa</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3.5 w-3.5" />
                                <span>Mở khóa</span>
                              </>
                            )}
                          </button>

                          {u.id !== props.currentAdminId && (
                            <button
                              type="button"
                              disabled={busyUserId === u.id}
                              onClick={() => setDeleteConfirmUser(u)}
                              title="Xóa vĩnh viễn tài khoản và bài làm của tài khoản này"
                              className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100 active:scale-[0.97] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </StaggerRow>
                );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={safeUserPage}
          totalPages={displayedTotalPages}
          totalItems={displayedTotalCount}
          pageSize={props.pageSize}
          itemLabel="tài khoản"
          onPageChange={(nextPage) => navigateUsers({ page: nextPage })}
        />
      </section>

      <AnimatedModal
        open={Boolean(resetConfirmUser)}
        onClose={() => setResetConfirmUser(null)}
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
                onClick={() => setResetConfirmUser(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Hệ thống sẽ sinh ngẫu nhiên một mật khẩu tạm mới (hiển thị một lần cho Quản trị viên ngay sau khi xác nhận, đồng thời tự động gửi qua Gmail nếu tài khoản đã lưu Gmail trong hồ sơ) cho tài khoản{" "}
              <strong>
                {resetConfirmUser.fullName} ({resetConfirmUser.username})
              </strong>
              . Người dùng sẽ bị đăng xuất khỏi mọi phiên hiện tại và{" "}
              <strong className="text-red-700">
                bắt buộc phải đổi mật khẩu mới
              </strong>{" "}
              ở lần đăng nhập kế tiếp mới được vào hệ thống.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetConfirmUser(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyUserId === resetConfirmUser.id}
                onClick={() => void handleResetPassword(resetConfirmUser)}
                className="whitespace-nowrap rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Xác nhận sinh mật khẩu tạm
              </button>
            </div>
          </>
        )}
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(deleteConfirmUser)}
        onClose={() => setDeleteConfirmUser(null)}
        maxWidthClass="max-w-md"
        panelClassName="p-6 border-red-200"
      >
        {deleteConfirmUser && (
          <>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-red-700 flex items-center gap-2">
                <Trash2 className="h-4 w-4 shrink-0" />
                Xác nhận xóa vĩnh viễn tài khoản
              </h3>
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản{" "}
              <strong>
                {deleteConfirmUser.fullName} ({deleteConfirmUser.username})
              </strong>{" "}
              không? Thao tác này sẽ xóa toàn bộ danh sách lớp,{" "}
              <strong>{deleteConfirmUser._count.attempts} lượt làm bài</strong>,
              điểm số và dữ liệu học tập của tài khoản này và{" "}
              <strong className="text-red-700">không thể hoàn tác</strong>.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="whitespace-nowrap rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyUserId === deleteConfirmUser.id}
                onClick={() => void handleDeleteUser(deleteConfirmUser)}
                className="whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busyUserId === deleteConfirmUser.id
                  ? "Đang xóa..."
                  : "Xác nhận xóa vĩnh viễn"}
              </button>
            </div>
          </>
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
              placeholder="Ví dụ: Sai MSSV, không thuộc danh sách lớp..."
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
                {giftCoinsUser.fullName}{" "}
                <span className="font-mono text-slate-600">
                  ({giftCoinsUser.username})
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
    </PageFadeIn>
  );
}
