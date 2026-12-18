import { buildPageMetadata } from "@/lib/seo";
import { UnifiedProfileView } from "@/components/UnifiedProfileView";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Hồ sơ & Nhân vật",
  description: "Quản lý hồ sơ cá nhân, linh thú và trang bị trên Learn on FBU.",
  canonicalPath: "/profile",
  noIndex: true,
});

export default async function UnifiedProfilePage() {
  return <UnifiedProfileView />;
}
