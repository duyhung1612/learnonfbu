import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyUnsubscribeToken } from "@/lib/email-queue-policy";
import { extractClientIpInfo, recordAccessLogAsync } from "@/lib/access-log";

export const runtime = "nodejs";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHtmlPage(params: {
  title: string;
  heading: string;
  bodyHtml: string;
  status?: number;
}): NextResponse {
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:480px;margin:40px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px 24px;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
    <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:#1d4ed8;">Learn on FBU</p>
    <h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;">${escapeHtml(params.heading)}</h1>
    ${params.bodyHtml}
  </div>
</body>
</html>`;
  return new NextResponse(html, {
    status: params.status ?? 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function applyUnsubscribe(token: string | null, request: Request) {
  const verified = verifyUnsubscribeToken(token);
  if (!verified) {
    return { ok: false as const, error: "Liên kết ngừng nhận thông báo không hợp lệ hoặc đã cũ." };
  }

  const user = await prisma.user.findUnique({
    where: { id: verified.userId },
    select: { id: true, username: true, email: true, emailNotificationsEnabled: true },
  });
  if (!user) {
    return { ok: false as const, error: "Không tìm thấy tài khoản tương ứng." };
  }

  if (user.emailNotificationsEnabled) {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailNotificationsEnabled: false },
    });
    recordAccessLogAsync({
      userId: user.id,
      username: user.username,
      action: "EMAIL_NOTIFICATIONS_UNSUBSCRIBED",
      detail: `Sinh viên ngừng nhận email thông báo qua liên kết trong thư (${verified.email})`,
      ...extractClientIpInfo(request),
    });
  }

  return { ok: true as const, email: verified.email };
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const verified = verifyUnsubscribeToken(token);
  if (!verified || !token) {
    return renderHtmlPage({
      title: "Liên kết không hợp lệ — Learn on FBU",
      heading: "Liên kết ngừng nhận thông báo không hợp lệ",
      status: 400,
      bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">Bạn có thể đăng nhập Learn on FBU và bật/tắt nhận email thông báo trong mục Trang cá nhân.</p>`,
    });
  }

  return renderHtmlPage({
    title: "Ngừng nhận email thông báo — Learn on FBU",
    heading: "Ngừng nhận email thông báo học tập?",
    bodyHtml: `
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">
        Xác nhận ngừng gửi các email thông báo bài kiểm tra mới, nhắc lượt làm bài và nhắc sắp hết hạn đợt tới địa chỉ <strong>${escapeHtml(verified.email)}</strong>.
      </p>
      <p style="margin:0 0 18px;font-size:13px;line-height:1.55;color:#475569;">
        Lưu ý: Bạn vẫn sẽ nhận được các thư bắt buộc liên quan đến tài khoản, mật khẩu tạm và duyệt lớp.
      </p>
      <form method="POST" action="/api/public/email-unsubscribe?token=${encodeURIComponent(token)}">
        <button type="submit" style="width:100%;padding:12px 16px;border:none;border-radius:10px;background:#1d4ed8;color:#fff;font-size:14px;font-weight:700;cursor:pointer;">
          Xác nhận ngừng nhận email thông báo
        </button>
      </form>
    `,
  });
}

export async function POST(request: NextRequest) {
  let token = request.nextUrl.searchParams.get("token");
  if (!token) {
    const contentType = request.headers.get("content-type")?.toLowerCase() || "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const fd = await request.formData().catch(() => null);
      const raw = fd?.get("token");
      if (typeof raw === "string") token = raw;
    } else if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
      if (typeof body?.token === "string") token = body.token;
    }
  }

  const result = await applyUnsubscribe(token, request);
  if (!result.ok) {
    return renderHtmlPage({
      title: "Không thể cập nhật — Learn on FBU",
      heading: "Không thể ngừng nhận thông báo",
      status: 400,
      bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(result.error)}</p>`,
    });
  }

  return renderHtmlPage({
    title: "Đã ngừng nhận thông báo — Learn on FBU",
    heading: "Đã ngừng nhận email thông báo",
    bodyHtml: `
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">
        Hệ thống đã tắt gửi email thông báo học tập (bài mới, nhắc lượt làm bài, nhắc hạn đợt) cho <strong>${escapeHtml(result.email)}</strong>.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.55;color:#475569;">
        Các email bắt buộc về tài khoản, mật khẩu tạm và trạng thái duyệt lớp vẫn được gửi bình thường. Bạn có thể bật lại bất cứ lúc nào trong Trang cá nhân trên Learn on FBU.
      </p>
    `,
  });
}
