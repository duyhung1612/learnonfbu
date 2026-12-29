import { normalizeRoleTerminologyForDisplay } from "@/lib/role-terminology";

const ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCESS: "Đăng nhập thành công",
  LOGIN_FAILED: "Đăng nhập thất bại",
  LOGIN_BLOCKED_PENDING: "Đăng nhập khi chờ duyệt",
  LOGIN_BLOCKED_REJECTED: "Đăng nhập khi bị từ chối",
  LOGOUT: "Đăng xuất",
  REGISTER_PENDING: "Đăng ký chờ duyệt",
  START_EXAM: "Bắt đầu làm bài",
  SUBMIT_EXAM: "Nộp bài kiểm tra",
  AUTO_SUBMIT_EXAM: "Tự động nộp khi hết giờ",
  ANTI_CHEAT_AUTO_SUBMIT: "Tự nộp do chuyển tab",
  ANTI_CHEAT_AUTO_LOCK_3D: "Khóa 3 ngày do rời tab 30 lần",
  AUTO_UNLOCK_EXPIRED_LOCK: "Tự mở khóa khi hết hạn",
  PASSWORD_CHANGED: "Đổi mật khẩu",
  CHANGE_PASSWORD_FAILED: "Đổi mật khẩu thất bại",
  PASSWORD_RESET_REQUEST: "Yêu cầu cấp lại mật khẩu",
  PASSWORD_RESET_REQUEST_DONE: "Đã cấp lại mật khẩu",
  PASSWORD_RESET_REQUEST_CANCELLED: "Hủy yêu cầu mật khẩu",
  PASSWORD_RESET_REQUEST_ARCHIVED: "Đã dọn yêu cầu MK cũ",
  COMPLETE_PROFILE: "Hoàn thiện hồ sơ",
  CONFIRM_PROFILE_INFO: "Xác nhận thông tin cá nhân",
  UPDATE_PROFILE: "Cập nhật hồ sơ",
  UPDATE_SLOGAN_PREFERENCE: "Cập nhật slogan cá nhân",
  PROFILE_PASSWORD_FAILED: "Đổi mật khẩu hồ sơ lỗi",
  BUY_AVATAR_ITEM: "Mua phụ kiện nhân vật",
  ADMIN_CREATE_USER: "Admin tạo tài khoản",
  ADMIN_UPDATE_USER: "Admin cập nhật tài khoản",
  ADMIN_LOCK_USER: "Admin khóa tài khoản",
  ADMIN_UNLOCK_USER: "Admin mở khóa tài khoản",
  ADMIN_LAUNCH_PROFILE_CHECK: "Bật đợt kiểm tra thông tin SV",
  ADMIN_CREATE_ANNOUNCEMENT: "Tạo thông báo toàn web",
  ADMIN_UPDATE_ANNOUNCEMENT: "Sửa thông báo toàn web",
  ADMIN_DELETE_ANNOUNCEMENT: "Xóa thông báo toàn web",
  ADMIN_CREATE_SLOGAN: "Thêm mẫu slogan",
  ADMIN_UPDATE_SLOGAN: "Sửa mẫu slogan",
  ADMIN_DELETE_SLOGAN: "Xóa mẫu slogan",
  ADMIN_APPROVE_USER: "Admin duyệt tài khoản",
  ADMIN_REJECT_USER: "Admin từ chối tài khoản",
  ADMIN_APPROVE_ENROLLMENT: "Admin duyệt vào lớp",
  ADMIN_REJECT_ENROLLMENT: "Admin từ chối vào lớp",
  ADMIN_APPROVE_ORDER: "Admin duyệt đơn mở lớp",
  ADMIN_REJECT_ORDER: "Admin từ chối duyệt đơn",
  ADMIN_ARCHIVE_USER: "Chuyển TK vào kho lưu trữ",
  ADMIN_ARCHIVE_ENROLLMENT: "Gỡ lớp tự ý vào kho lưu trữ",
  ADMIN_RESTORE_ARCHIVE: "Khôi phục từ kho lưu trữ",
  ADMIN_SOURCE_REVIEW_KEEP: "Xác nhận giữ nguồn TK/lớp",
  ADMIN_DELETE_USER: "Admin xóa tài khoản",
  ADMIN_TRASH_USER: "Chuyển TK vào thùng rác 30 ngày",
  ADMIN_RESTORE_USER: "Khôi phục TK từ thùng rác",
  USER_TRASH_AUTO_PURGED: "Tự xóa vĩnh viễn TK quá 30 ngày",
  ADMIN_GIFT_COINS: "Admin tặng Xu Chăm",
  ADMIN_IMPORT_USERS: "Admin nhập Excel/CSV",
  ADMIN_CREATE_BATCH: "Admin tạo đợt ôn thi",
  ADMIN_UPDATE_BATCH: "Admin sửa đợt ôn thi",
  ADMIN_EXPORT_BATCH_STUDENTS: "Xuất danh sách SV đợt",
  ADMIN_PURGE_EXPIRED_BATCH_STUDENTS: "Dọn tài khoản hết hạn đợt",
  ADMIN_GRANT_EXAM_COLLABORATOR: "Chia sẻ quyền đề thi",
  ADMIN_CANCEL_PASSWORD_RESET_REQUEST: "Hủy yêu cầu quên MK",
  ADMIN_SEND_NOTICE_EMAIL: "Admin gửi thông báo Gmail",
  ADMIN_TEST_EMAIL: "Kiểm tra gửi email",
  ADMIN_UPDATE_SUPPORT_TICKET: "Cập nhật tin nhắn CSKH",
  ADMIN_TRANSFER_TEACHER_DATA: "Chuyển dữ liệu giảng viên",
  TEACHER_CREATE_CLASS: "Tạo lớp học phần",
  TEACHER_UPDATE_CLASS: "Cập nhật lớp học phần",
  TEACHER_DELETE_CLASS: "Xóa lớp học phần",
  TEACHER_ADD_STUDENT_CLASS: "Thêm SV vào lớp",
  TEACHER_TRANSFER_STUDENT: "Chuyển lớp sinh viên",
  TEACHER_REMOVE_STUDENT_CLASS: "Gỡ SV khỏi lớp",
  TEACHER_APPROVE_STUDENT: "Duyệt sinh viên vào lớp",
  TEACHER_REJECT_STUDENT: "Từ chối sinh viên",
  TEACHER_APPROVE_ENROLLMENT: "Giảng viên duyệt vào lớp",
  TEACHER_REJECT_ENROLLMENT: "Giảng viên từ chối vào lớp",
  TEACHER_APPROVE_ORDER: "Giảng viên duyệt đơn mở lớp",
  TEACHER_REJECT_ORDER: "Giảng viên từ chối duyệt đơn",
  TEACHER_SET_STUDENT_PENDING: "Chuyển SV về chờ duyệt",
  TEACHER_UPDATE_STUDENT_STATUS: "Cập nhật trạng thái SV",
  TEACHER_APPROVE_ORDER_ENROLL: "Duyệt đơn & mở lớp",
  TEACHER_UPDATE_MATERIAL_ORDER: "Cập nhật đơn mua lớp",
  TEACHER_CREATE_CLASS_MATERIAL: "Thêm tài liệu lớp",
  TEACHER_DELETE_CLASS_MATERIAL: "Xóa tài liệu lớp",
  CREATE_DRAFT_EXAM: "Tạo bài kiểm tra nháp",
  PUBLISH_EXAM: "Xuất bản bài kiểm tra",
  EXAM_MOVE_TO_TRASH: "Chuyển đề vào thùng rác",
  EXAM_RESTORE_FROM_TRASH: "Khôi phục đề từ thùng rác",
  EXAM_PERMANENT_DELETE: "Xóa vĩnh viễn đề thi",
  ATTEMPT_MOVE_TO_TRASH: "Chuyển bài làm vào thùng rác",
  REPORT_QUESTION_BUG: "Báo lỗi câu hỏi",
  SUBMIT_FEEDBACK: "Gửi góp ý",
  REPLY_FEEDBACK: "Phản hồi góp ý",
  SHARE_MEDIA_RESOURCE: "Chia sẻ link giải trí",
  AWARD_MONTHLY_TOP3: "Chốt thưởng Top 3 tháng",
  CRON_EXPIRE_ATTEMPTS: "Hệ thống tự chốt bài hết giờ",
  UPDATE_APP_SETTINGS: "Cập nhật cài đặt web",
  UPDATE_LEADERBOARD_THEME: "Cập nhật theme Bảng Phong Thần",
  RESET_LEADERBOARD_THEME: "Đặt lại theme Bảng Phong Thần",
  PUBLIC_FREE_CLASS_ENROLL: "Gửi yêu cầu vào lớp miễn phí",
  PUBLIC_MATERIAL_ORDER: "Tạo đơn mua lớp",
  PUBLIC_SUPPORT_MESSAGE: "Gửi tin nhắn CSKH",
  ORDER_BILL_UPLOADED: "Tải ảnh bill chuyển khoản",
  ORDER_TRANSFER_REPORTED: "Báo đã chuyển khoản",
  SEPAY_AUTO_APPROVE: "SePay ghi nhận thanh toán",
  SEPAY_PAYMENT_PENDING_APPROVAL: "SePay ghi nhận TT (chờ duyệt)",
  MOMO_PAYMENT_PENDING_APPROVAL: "MoMo ghi nhận TT (chờ duyệt)",
  SEPAY_WEBHOOK_REJECTED: "SePay từ chối webhook",
  SEPAY_WEBHOOK_IGNORED: "SePay bỏ qua giao dịch",
  GOOGLE_FORM_AUTO_CREATE_USER: "Tự duyệt & tạo TK (Google Form)",
  GOOGLE_FORM_EXISTING_ADD_CLASS: "Nick cũ tự vào lớp free (Google Form)",
  GOOGLE_FORM_PENDING_ADMIN: "Google Form chờ Admin kiểm tra (>2 MSV)",
  GOOGLE_FORM_CLASS_PENDING_ADMIN: "Google Form thêm yêu cầu lớp chờ duyệt",
  GOOGLE_FORM_RESEND_CREDENTIALS: "Gửi lại Gmail (Google Form)",
  GOOGLE_FORM_CONFLICT_EMAIL: "Google Form trùng MSV khác Gmail",
  GOOGLE_FORM_REJECTED: "Chặn dòng Google Form lỗi",
  GOOGLE_FORM_AUTO_PAUSED: "Tự tạm dừng Google Form",
  TOEIC_FORM_ORDER_CREATED: "Tạo đơn TOEIC 30k (Google Form)",
  TOEIC_FORM_DUPLICATE_IGNORED: "Bỏ qua gửi lặp Form TOEIC",
  TOEIC_FORM_ALREADY_ENROLLED: "Form TOEIC — SV đã ở trong lớp",
  TOEIC_FORM_REJECTED: "Chặn dòng Form TOEIC lỗi",
  TOEIC_FORM_CONFLICT_EMAIL: "Form TOEIC trùng MSV khác Gmail",
  TOEIC_SEPAY_AUTO_ENROLL_NEW: "SePay tự tạo TK & vào lớp TOEIC",
  TOEIC_SEPAY_AUTO_ENROLL_EXISTING: "SePay tự thêm TK cũ vào lớp TOEIC",
  TOEIC_SEPAY_ALREADY_ENROLLED: "SePay ghi nhận SV đã có lớp TOEIC",
  TOEIC_SEPAY_WRONG_AMOUNT: "SePay sai số tiền đơn TOEIC",
  TOEIC_SEPAY_NEEDS_SUPPORT: "Đơn TOEIC đã TT nhưng cần CSKH",
  TOEIC_SEPAY_UNMATCHED_INBOX: "Lưu GD SePay chưa khớp / đến sớm",
  TOEIC_ADMIN_MANUAL_APPROVE: "Admin duyệt tay đơn TOEIC",
  TOEIC_ADMIN_RESEND_EMAIL: "Admin gửi lại Gmail đơn TOEIC",
  TOEIC_ADMIN_UPDATE_EMAIL: "Admin sửa Gmail đơn TOEIC",
  CRON_TOEIC_PROMO: "Gửi ngầm quảng bá TOEIC",
  TOEIC_PROMO_QUEUE_ENQUEUE: "Nạp hàng đợi gửi ngầm TOEIC",
  TOEIC_PROMO_QUEUE_CONTROL: "Bật/tắt gửi ngầm TOEIC",
};

export function formatAccessLogActionLabel(action: string): string {
  if (!action) return "—";
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  return action
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

export function formatAccessLogActor(
  username: string,
  fullName: string | null
): { usernameLabel: string; fullNameLabel: string } {
  const cleanUser = (username || "").trim();
  const cleanFull = (fullName || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleanUser === "GOOGLE_FORM_WEBHOOK") {
    return {
      usernameLabel: "GOOGLE_FORM",
      fullNameLabel: cleanFull || "Hệ thống Google Form",
    };
  }
  if (cleanUser === "VERCEL_CRON") {
    return {
      usernameLabel: "CRON_HỆ_THỐNG",
      fullNameLabel: cleanFull || "Tác vụ tự động",
    };
  }

  return {
    usernameLabel: cleanUser || "—",
    fullNameLabel: cleanFull || "—",
  };
}

export function formatAccessLogDetail(
  detail: string | null | undefined,
  ipAddress?: string | null
): string {
  if (!detail) return "—";
  let text = detail.trim();

  // Sửa bản ghi nộp bài cũ bị "Điểm: null/10 (null/N)"
  text = text.replace(
    /-\s*Điểm:\s*null\/10\s*\(null\/(\d+)\)/gi,
    "- Đang chờ chấm tự luận ($1 câu)"
  );
  text = text.replace(/Điểm:\s*null\/10/gi, "Đang chờ chấm tự luận");

  // Bỏ [XFF: ...] bị lặp lại cùng IP đã hiển thị ở cột IP
  const cleanIp = (ipAddress || "").trim();
  text = text.replace(/\s*\[XFF:\s*([^\]]+)\]/gi, (full, xffVal: string) => {
    const trimmedXff = xffVal.trim();
    if (!cleanIp || trimmedXff === cleanIp) {
      return "";
    }
    return ` (Proxy: ${trimmedXff})`;
  });

  // Việt hóa một số nhãn trạng thái/vai trò tiếng Anh thô trong detail
  text = text
    .replace(/\brole=STUDENT\b/g, "vai trò=Sinh viên")
    .replace(/\brole=TEACHER\b/g, "vai trò=Giảng viên")
    .replace(/\brole=ADMIN\b/g, "vai trò=Quản trị")
    .replace(/\bstatus=ACTIVE\b/g, "trạng thái=Hoạt động")
    .replace(/\bstatus=PENDING\b/g, "trạng thái=Chờ duyệt")
    .replace(/\bstatus=LOCKED\b/g, "trạng thái=Đã khóa")
    .replace(/\bstatus=REJECTED\b/g, "trạng thái=Từ chối")
    .replace(/\bisPremium=true\b/g, "Premium=Bật")
    .replace(/\bisPremium=false\b/g, "Premium=Tắt")
    .replace(/\bisTestAccount=true\b/g, "TK Test=Có")
    .replace(/\bisTestAccount=false\b/g, "TK Test=Không")
    .replace(/→\s*RESOLVED\b/g, "→ Đã sửa")
    .replace(/→\s*EXPLAINED\b/g, "→ Đã giải thích")
    .replace(/→\s*IN_PROGRESS\b/g, "→ Đang xử lý")
    .replace(/→\s*REJECTED\b/g, "→ Không phải lỗi")
    .replace(/->\s*RESOLVED\b/g, "→ Đã xử lý xong")
    .replace(/->\s*REPLIED\b/g, "→ Đã phản hồi")
    .replace(/->\s*NEW\b/g, "→ Mới")
    .replace(/\bMSSV\b/g, "MSV")
    .replace(/\s{2,}/g, " ")
    .trim();

  text = normalizeRoleTerminologyForDisplay(text);

  return text || "—";
}
