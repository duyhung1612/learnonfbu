import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { UnifiedProfileView } from "@/components/UnifiedProfileView";

export const dynamic = "force-dynamic";

export default async function StudentProfilePage() {
  const user = await requireUser();
  if (user.role !== "STUDENT") {
    redirect("/profile");
  }
  return <UnifiedProfileView />;
}
