import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function TeacherResultsRedirectPage() {
  await requireRole(["TEACHER", "ADMIN"]);
  redirect("/teacher/submissions");
}
