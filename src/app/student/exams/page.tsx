import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function StudentExamsRedirectPage() {
  await requireRole(["STUDENT"]);
  redirect("/student");
}
