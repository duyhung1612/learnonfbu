import { buildPageMetadata } from "@/lib/seo";
import { PublicPortalHubPage } from "@/components/PublicPortalHubPage";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Kho đề ôn tiếng Anh FBU",
  description:
    "Kho đề kiểm tra, bài tập luyện thi và tài liệu theo từng lớp học phần tiếng Anh FBU.",
  canonicalPath: "/kho-de",
});

export default function ExamBankPage() {
  return <PublicPortalHubPage kind="kho-de" />;
}
