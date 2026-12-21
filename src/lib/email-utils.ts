/**
 * Các helper xử lý chuỗi email thuần túy (không import nodemailer/prisma)
 * để tránh kéo thư viện gửi mail nặng vào các trang SSR và API không gửi mail.
 */

export function isValidEmailFormat(email: string | null | undefined): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(trimmed);
}

export function normalizeOptionalEmail(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  return isValidEmailFormat(trimmed) ? trimmed : null;
}

export function getConfiguredSenderEmail(): string | null {
  return normalizeOptionalEmail(process.env.GMAIL_USER?.trim());
}

export function extractEmailFromContact(
  contact: string | null | undefined
): string | null {
  if (!contact) return null;
  const match = contact.trim().match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (!match) return null;
  return normalizeOptionalEmail(match[0]);
}
