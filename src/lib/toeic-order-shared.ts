export const TOEIC_ORDER_AMOUNT_VND = 30_000;
export const TOEIC_DEFAULT_CLASS_CODE = "TOEIC";
export const TOEIC_ORDER_PREFIX = "FBUT";

export const TOEIC_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdmBlCMyv1P9G6S1GJ6FiU99PkhnRcNjJpCcCdjJu_RdkWUgg/viewform";
export const TOEIC_PROMO_DISMISS_COOKIE = "fbu_toeic_promo_dismissed_v1";
export const TOEIC_PROMO_DISMISS_STORAGE_KEY = "fbu_toeic_promo_dismissed_v1";
export const TOEIC_PROMO_BANNER_TEXT =
  "TOEIC Chủ nhật thi rồi — ôn cấp tốc Part 5, Part 6, Part 7 chỉ 30.000đ, đăng ký Form, quét QR là tự vào lớp";
export const TOEIC_PROMO_SLOGAN_TEXT =
  "Chủ nhật thi TOEIC — ôn đúng Part 5, 6, 7, vào lớp trong vài phút";
export const TOEIC_PROMO_DEDUP_PREFIX = "promo_toeic_k12_202612:";
export const TOEIC_PROMO_SUBJECT =
  "Ôn cấp tốc TOEIC Part 5, 6, 7 trước kỳ thi Chủ nhật — Learn on FBU";
export const TOEIC_PROMO_EMAIL_TITLE =
  "Lớp ôn cấp tốc TOEIC 30.000đ — Chủ nhật thi";
export const TOEIC_PROMO_EMAIL_PARAGRAPHS = [
  "Chủ nhật này thi TOEIC rồi — nếu bạn cần ôn cấp tốc, lớp TOEIC trên Learn on FBU hiện mở với học phí 30.000đ.",
  "Trong lớp đã có sẵn bộ luyện tập TOEIC Part 5, Part 6 (64 câu) và Part 7 (108 câu) để bạn ôn trực tiếp, chấm điểm tức thì và xem lời giải chi tiết.",
  "Cách vào lớp tự động: (1) Điền Google Form TOEIC bên dưới trước -> (2) Web gửi Gmail kèm mã QR riêng đúng 30.000đ -> (3) Quét QR chuyển khoản và giữ nguyên nội dung chuyển khoản (không sửa mã đơn) -> (4) SePay khớp mã đơn sẽ tự tạo/kích hoạt tài khoản, tự duyệt vào lớp TOEIC và gửi thông tin đăng nhập qua Gmail.",
  "Lưu ý: Hãy điền đúng Gmail đang dùng và không tự chuyển khoản khi chưa nhận Gmail QR riêng.",
] as const;
export const TOEIC_PROMO_EMAIL_CTA_LABEL =
  "Link Google Form đăng ký lớp TOEIC (30.000đ)";
export const TOEIC_PROMO_EMAIL_FOOTER =
  "Cần hỗ trợ nhanh, bạn nhắn Zalo CSKH Learn on FBU: 0356458178.";

export type ToeicOrderStatus =
  | "WAITING_PAYMENT"
  | "PAID_PROCESSING"
  | "ENROLLED_NEW_ACCOUNT"
  | "ENROLLED_EXISTING_ACCOUNT"
  | "ALREADY_ENROLLED_COMPLETED"
  | "EMAIL_FAILED"
  | "WRONG_AMOUNT"
  | "NEEDS_SUPPORT";

export type OrderLookupDisplayStatus =
  | "WAITING_PAYMENT"
  | "PAID"
  | "ENROLLED"
  | "ERROR_CONTACT_SUPPORT"
  | "CANCELLED";

export const TOEIC_STATUS_META: Record<
  string,
  { label: string; shortLabel: string; badgeCls: string }
> = {
  WAITING_PAYMENT: {
    label: "Chờ thanh toán (30.000đ)",
    shortLabel: "Chờ thanh toán",
    badgeCls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  PAID_PROCESSING: {
    label: "Đã thanh toán — Đang xử lý",
    shortLabel: "Đang xử lý",
    badgeCls: "border-sky-300 bg-sky-50 text-sky-800",
  },
  ENROLLED_NEW_ACCOUNT: {
    label: "Đã vào lớp (Tạo TK mới)",
    shortLabel: "Đã vào lớp (TK mới)",
    badgeCls: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  ENROLLED_EXISTING_ACCOUNT: {
    label: "Đã vào lớp (Giữ MK cũ)",
    shortLabel: "Đã vào lớp (TK cũ)",
    badgeCls: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  ALREADY_ENROLLED_COMPLETED: {
    label: "Đã hoàn tất (Đã ở trong lớp TOEIC)",
    shortLabel: "Đã có lớp trước đó",
    badgeCls: "border-indigo-300 bg-indigo-50 text-indigo-800",
  },
  EMAIL_FAILED: {
    label: "Đã vào lớp — Lỗi gửi Gmail",
    shortLabel: "Lỗi gửi Gmail",
    badgeCls: "border-rose-300 bg-rose-50 text-rose-800",
  },
  WRONG_AMOUNT: {
    label: "Chuyển sai số tiền (≠ 30.000đ)",
    shortLabel: "Sai số tiền",
    badgeCls: "border-red-300 bg-red-50 text-red-800",
  },
  NEEDS_SUPPORT: {
    label: "Cần Admin / CSKH đối soát",
    shortLabel: "Cần CSKH",
    badgeCls: "border-rose-300 bg-rose-50 text-rose-800",
  },
};

export const SEPAY_INBOX_STATUS_META: Record<
  string,
  { label: string; badgeCls: string }
> = {
  UNMATCHED_ORDER: {
    label: "Chưa khớp đơn (có thể tiền đến sớm)",
    badgeCls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  MISSING_CODE: {
    label: "Thiếu / sai mã đơn",
    badgeCls: "border-rose-300 bg-rose-50 text-rose-800",
  },
  WRONG_AMOUNT: {
    label: "Sai số tiền",
    badgeCls: "border-red-300 bg-red-50 text-red-800",
  },
  AMBIGUOUS: {
    label: "Trùng nhiều mã đơn",
    badgeCls: "border-rose-300 bg-rose-50 text-rose-800",
  },
  MATCHED_TOEIC: {
    label: "Đã khớp đơn TOEIC",
    badgeCls: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  MATCHED_REGULAR: {
    label: "Đã khớp đơn thường",
    badgeCls: "border-slate-300 bg-slate-100 text-slate-700",
  },
  IGNORED_MANUAL: {
    label: "Admin đã bỏ qua",
    badgeCls: "border-slate-300 bg-slate-100 text-slate-600",
  },
  PROCESSING_ERROR: {
    label: "Lỗi xử lý giao dịch",
    badgeCls: "border-red-300 bg-red-50 text-red-800",
  },
};

export const EMAIL_STATUS_META: Record<
  string,
  { label: string; badgeCls: string }
> = {
  SENT: {
    label: "Đã gửi",
    badgeCls: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  ALREADY_SENT: {
    label: "Đã gửi trước đó",
    badgeCls: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  DEDUP_SENT: {
    label: "Đã gửi trước đó",
    badgeCls: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  QUEUED: {
    label: "Đang xếp hàng",
    badgeCls: "border-amber-200 bg-amber-50 text-amber-800",
  },
  QUOTA_EXCEEDED: {
    label: "Chờ hạn mức Gmail",
    badgeCls: "border-rose-200 bg-rose-50 text-rose-800",
  },
  FAILED: {
    label: "Gửi lỗi",
    badgeCls: "border-red-200 bg-red-50 text-red-800",
  },
  PERMANENT_FAILURE: {
    label: "Gmail sai / không tồn tại",
    badgeCls: "border-slate-300 bg-slate-200 text-slate-900",
  },
  SKIPPED: {
    label: "Chưa cấu hình Gmail",
    badgeCls: "border-slate-200 bg-slate-100 text-slate-700",
  },
  NO_EMAIL: {
    label: "Thiếu Gmail",
    badgeCls: "border-red-200 bg-red-50 text-red-800",
  },
  IN_PROGRESS: {
    label: "Đang gửi",
    badgeCls: "border-sky-200 bg-sky-50 text-sky-800",
  },
};

export const LOOKUP_STATUS_META: Record<
  OrderLookupDisplayStatus,
  { label: string; badgeCls: string; description: string }
> = {
  WAITING_PAYMENT: {
    label: "Chờ thanh toán",
    badgeCls: "border-amber-300 bg-amber-50 text-amber-900",
    description:
      "Đơn đã được tạo và đang chờ ngân hàng xác nhận chuyển khoản đúng số tiền kèm đúng mã nội dung.",
  },
  PAID: {
    label: "Đã thanh toán",
    badgeCls: "border-sky-300 bg-sky-50 text-sky-900",
    description:
      "Hệ thống đã ghi nhận tiền vào và đang xử lý kích hoạt quyền vào lớp.",
  },
  ENROLLED: {
    label: "Đã vào lớp",
    badgeCls: "border-emerald-300 bg-emerald-50 text-emerald-900",
    description:
      "Bạn đã được duyệt vào lớp học. Hãy đăng nhập Learn on FBU để bắt đầu ôn tập.",
  },
  ERROR_CONTACT_SUPPORT: {
    label: "Lỗi — Cần liên hệ CSKH",
    badgeCls: "border-rose-300 bg-rose-50 text-rose-900",
    description:
      "Đơn có vấn đề cần đối soát (sai số tiền, trùng thông tin, hoặc lỗi gửi Gmail). Vui lòng nhắn Zalo/Messenger CSKH kèm mã đơn để được hỗ trợ ngay.",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeCls: "border-slate-300 bg-slate-100 text-slate-700",
    description: "Đơn này đã bị hủy và không còn hiệu lực.",
  },
};

export function mapOrderToLookupDisplayStatus(params: {
  orderStatus: "PENDING" | "CONFIRMED" | "CANCELLED";
  approvalStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  paymentConfirmed?: boolean;
  enrolledAt?: string | Date | null;
  toeicStatus?: string | null;
}): {
  displayStatus: OrderLookupDisplayStatus;
  displayMessage: string;
} {
  if (params.orderStatus === "CANCELLED") {
    return {
      displayStatus: "CANCELLED",
      displayMessage: "Đơn hàng đã bị hủy.",
    };
  }

  if (params.toeicStatus) {
    switch (params.toeicStatus) {
      case "WAITING_PAYMENT":
        return {
          displayStatus: "WAITING_PAYMENT",
          displayMessage:
            "Đơn lớp TOEIC đang chờ thanh toán đúng 30.000đ kèm đúng mã chuyển khoản.",
        };
      case "PAID_PROCESSING":
        return {
          displayStatus: "PAID",
          displayMessage:
            "Đã nhận chuyển khoản 30.000đ. Hệ thống đang hoàn tất duyệt vào lớp TOEIC.",
        };
      case "ENROLLED_NEW_ACCOUNT":
        return {
          displayStatus: "ENROLLED",
          displayMessage:
            "Đã thanh toán 30.000đ, đã tạo tài khoản theo MSV và duyệt vào lớp TOEIC. Kiểm tra Gmail (cả mục Spam) để nhận mật khẩu tạm lần đầu.",
        };
      case "ENROLLED_EXISTING_ACCOUNT":
        return {
          displayStatus: "ENROLLED",
          displayMessage:
            "Đã thanh toán 30.000đ và duyệt thêm lớp TOEIC vào tài khoản hiện có (giữ nguyên mật khẩu cũ).",
        };
      case "ALREADY_ENROLLED_COMPLETED":
        return {
          displayStatus: "ENROLLED",
          displayMessage:
            "Tài khoản của bạn đã ở trong lớp TOEIC sẵn rồi. Hệ thống đã ghi nhận hoàn tất, không tạo trùng tài khoản.",
        };
      case "EMAIL_FAILED":
        return {
          displayStatus: "ERROR_CONTACT_SUPPORT",
          displayMessage:
            "Bạn đã được duyệt vào lớp TOEIC, nhưng hệ thống gửi Gmail xác nhận/mật khẩu bị lỗi. Vui lòng liên hệ CSKH kèm mã đơn để được gửi lại ngay.",
        };
      case "WRONG_AMOUNT":
        return {
          displayStatus: "ERROR_CONTACT_SUPPORT",
          displayMessage:
            "Hệ thống ghi nhận giao dịch chuyển sai số tiền (yêu cầu đúng 30.000đ) nên chưa tự duyệt. Vui lòng liên hệ CSKH kèm mã đơn để đối soát.",
        };
      case "NEEDS_SUPPORT":
      default:
        return {
          displayStatus: "ERROR_CONTACT_SUPPORT",
          displayMessage:
            "Đơn TOEIC cần Admin/CSKH kiểm tra đối soát thủ công. Vui lòng nhắn CSKH kèm mã đơn.",
        };
    }
  }

  if (params.approvalStatus === "REJECTED") {
    return {
      displayStatus: "ERROR_CONTACT_SUPPORT",
      displayMessage:
        "Đơn chưa được duyệt mở lớp. Vui lòng liên hệ CSKH kèm mã đơn để được hỗ trợ.",
    };
  }

  if (
    params.orderStatus === "CONFIRMED" &&
    (params.approvalStatus === "APPROVED" || Boolean(params.enrolledAt))
  ) {
    return {
      displayStatus: "ENROLLED",
      displayMessage: "Đơn đã được xác nhận và mở quyền vào lớp học.",
    };
  }

  if (params.paymentConfirmed || params.orderStatus === "CONFIRMED") {
    return {
      displayStatus: "PAID",
      displayMessage:
        "Đã ghi nhận thanh toán. Đơn đang chờ xác nhận mở lớp.",
    };
  }

  return {
    displayStatus: "WAITING_PAYMENT",
    displayMessage:
      "Đơn đang chờ thanh toán. Sau khi chuyển khoản đúng mã đơn, vui lòng bấm Làm mới để kiểm tra.",
  };
}
