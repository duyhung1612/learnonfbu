import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { buildPageMetadata } from "@/lib/seo";
import { UnifiedProfileView } from "@/components/UnifiedProfileView";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Trang cá nhân Sinh viên",
  description: "Tùy chỉnh nhân vật, linh thú và thông tin cá nhân trên Learn on FBU.",
  canonicalPath: "/student/profile",
  noIndex: true,
});

export default async function StudentProfilePage() {
  const user = await requireUser();
  if (user.role !== "STUDENT") {
    redirect("/profile");
  }
  return <UnifiedProfileView />;
}
