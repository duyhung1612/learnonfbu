import { buildPageMetadata } from "@/lib/seo";
import { resolveCredentialCopyTicket } from "@/lib/credential-copy-ticket";
import { CredentialCopyClient } from "@/components/CredentialCopyClient";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Copy thông tin đăng nhập",
  description:
    "Sao chép chính xác tên đăng nhập và mật khẩu tạm để dán vào trang đăng nhập Learn on FBU.",
  canonicalPath: "/login/copy",
  noIndex: true,
});

export default async function CredentialCopyPage({
  searchParams,
}: {
  searchParams?: Promise<{ t?: string; focus?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const token = typeof sp.t === "string" ? sp.t.trim() : "";
  const rawFocus = typeof sp.focus === "string" ? sp.focus.trim().toLowerCase() : "";
  const focus: "username" | "password" | "both" | null =
    rawFocus === "username" || rawFocus === "password" || rawFocus === "both"
      ? rawFocus
      : null;

  const ticket = await resolveCredentialCopyTicket(token);

  return <CredentialCopyClient ticket={ticket} focus={focus} />;
}
