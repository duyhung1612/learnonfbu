/**
 * Chính sách Content-Security-Policy dùng chung giữa `next.config.ts` và `src/proxy.ts`
 * để tránh lệch cấu hình và bật `upgrade-insecure-requests` theo môi trường production.
 */
function getConfiguredSupabaseOrigin(): string | null {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function buildContentSecurityPolicy(options?: {
  nonce?: string;
}): string {
  const isDev = process.env.NODE_ENV === "development";
  const shouldUpgradeInsecure =
    process.env.NODE_ENV === "production" &&
    process.env.DISABLE_HTTPS_UPGRADE !== "1";

  const nonceDirective = options?.nonce ? ` 'nonce-${options.nonce}'` : "";
  const scriptNonceExtra = options?.nonce ? " 'strict-dynamic'" : "";
  const supabaseOrigin = getConfiguredSupabaseOrigin();
  const connectSources = [
    "'self'",
    "blob:",
    "https://challenges.cloudflare.com",
    "https://www.googleapis.com",
    ...(supabaseOrigin ? [supabaseOrigin] : []),
  ].join(" ");

  return [
    "default-src 'self'",
    `script-src 'self'${nonceDirective}${scriptNonceExtra} https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${nonceDirective}`,
    "img-src 'self' data: blob: https://img.vietqr.io https://payment.momo.vn https://test-payment.momo.vn",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources}`,
    "object-src 'none'",
    "frame-src https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(shouldUpgradeInsecure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
