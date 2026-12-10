import { guardApi } from "@/lib/auth/api-guard";
import { handlePatchSupportTicket } from "@/lib/support-ticket";

export async function PATCH(request: Request) {
  const guard = await guardApi(["ADMIN"]);
  if (!guard.ok) return guard.response;
  return handlePatchSupportTicket(request, guard.user);
}
