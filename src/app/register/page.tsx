import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { RegisterForm } from "@/components/RegisterForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect(getHomePathForRole(user.role));
  }

  const classes = await prisma.class.findMany({
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });

  return <RegisterForm classes={classes} />;
}
