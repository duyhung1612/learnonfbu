export function isTurnstileEnabled(): boolean {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  return Boolean(siteKey && secretKey);
}

export async function verifyTurnstileToken(params: {
  token: string | null | undefined;
  remoteIp?: string | null;
}): Promise<{ ok: boolean; error?: string; bypassed?: boolean }> {
  if (!isTurnstileEnabled()) {
    return { ok: true, bypassed: true };
  }

  const secret = process.env.TURNSTILE_SECRET_KEY!.trim();
  const token = params.token?.trim();
  if (!token) {
    return {
      ok: false,
      error: "Vui lòng hoàn tất xác minh bảo mật trước khi tiếp tục.",
    };
  }

  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);
    if (params.remoteIp && params.remoteIp !== "unknown") {
      form.set("remoteip", params.remoteIp);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(4000),
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: "Không thể kiểm tra xác minh bảo mật. Vui lòng thử lại.",
      };
    }

    const data = (await res.json()) as { success?: boolean };
    if (!data.success) {
      return {
        ok: false,
        error:
          "Phiên xác minh bảo mật không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Không thể kết nối dịch vụ xác minh bảo mật. Vui lòng thử lại.",
    };
  }
}
