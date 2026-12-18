import { buildPageMetadata } from "@/lib/seo";
import { PublicPortalHubPage } from "@/components/PublicPortalHubPage";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Thi thử tiếng Anh FBU",
  description:
    "Luyện tập và thi thử tiếng Anh FBU trực tuyến với đầy đủ 5 dạng bài.",
  canonicalPath: "/thi-thu",
});

export default function MockExamPage() {
  return <PublicPortalHubPage kind="thi-thu" />;
}
