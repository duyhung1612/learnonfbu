import { buildPageMetadata } from "@/lib/seo";
import { PublicPortalHubPage } from "@/components/PublicPortalHubPage";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Thi thử & Luyện đề tiếng Anh FBU",
  description:
    "Luyện tập và thi thử tiếng Anh FBU trực tuyến với đầy đủ trắc nghiệm, tự luận, nghe, nối và đọc hiểu.",
  canonicalPath: "/practice",
});

export default function PracticePage() {
  return <PublicPortalHubPage kind="thi-thu" />;
}
