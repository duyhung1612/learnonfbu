import { buildPageMetadata } from "@/lib/seo";
import { PublicPortalHubPage } from "@/components/PublicPortalHubPage";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Thi thử tiếng Anh FBU",
  description:
    "Luyện tập và thi thử tiếng Anh FBU trực tuyến với đầy đủ trắc nghiệm, tự luận, nghe, nối và đọc hiểu.",
  canonicalPath: "/thi-thu",
});

export default function ThiThuPage() {
  return <PublicPortalHubPage kind="thi-thu" />;
}
