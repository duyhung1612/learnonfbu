export const COMMON_EMAIL_DOMAIN_TYPOS: Record<string, string> = {
  "gmai.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.co": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "yaho.com": "yahoo.com",
};

export function detectEmailDomainTypo(
  email: string | null | undefined
): { typoDomain: string; suggestedDomain: string } | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf("@");
  if (atIdx < 0) return null;
  const domain = trimmed.slice(atIdx + 1);
  const suggestedDomain = COMMON_EMAIL_DOMAIN_TYPOS[domain];
  if (!suggestedDomain) return null;
  return { typoDomain: domain, suggestedDomain };
}

export function formatGoogleFormErrorVi(
  reason?: string | null,
  sheetStatus?: string | null
): string {
  const raw = (reason || sheetStatus || "").trim();
  if (!raw) return "Không có chi tiết lỗi.";

  const lower = raw.toLowerCase();
  const notes: string[] = [];

  if (
    /550[- ]5\.4\.5|daily (?:user )?sending limit|sending limit exceeded|quota_exceeded|quota exceeded|chờ hạn mức/i.test(
      raw
    )
  ) {
    notes.push(
      "Gmail tạm chạm giới hạn gửi trong ngày (550-5.4.5), cần bấm Gửi lại khi mở hạn mức."
    );
  }
  if (/chờ xếp hàng gửi|rate_paced|queued/i.test(raw)) {
    notes.push(
      "Đang chờ xếp hàng gửi đều qua Gmail để tránh dồn thư cùng lúc."
    );
  }
  if (/resend http 403|testing emails|verify a domain/i.test(raw)) {
    notes.push("Kênh dự phòng Resend chưa xác thực tên miền gửi thư.");
  }
  if (lower.includes("quá nhiều lần") || lower.includes("rate")) {
    notes.push("Vượt giới hạn tốc độ gửi yêu cầu liên tiếp.");
  }

  if (notes.length > 0) {
    return notes.join(" ").replace(/\bMSSV\b/g, "MSV");
  }

  return raw.replace(/\bMSSV\b/g, "MSV");
}
