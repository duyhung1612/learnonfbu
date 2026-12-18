import { buildPageMetadata } from "@/lib/seo";
import { PublicPortalHubPage } from "@/components/PublicPortalHubPage";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Kết quả & Lịch sử làm bài",
  description:
    "Tra cứu kết quả bài kiểm tra, điểm từng phần và lịch sử ôn tập tiếng Anh FBU.",
  canonicalPath: "/results",
});

export default function ResultsPage() {
  return <PublicPortalHubPage kind="ket-qua" />;
}
