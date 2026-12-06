import { unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { RegisterForm } from "@/components/RegisterForm";

export const dynamic = "force-dynamic";

const getCachedClasses = unstable_cache(
  async () => {
    return prisma.class.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    });
  },
  ["register-class-options"],
  { revalidate: 30, tags: ["classes"] }
);

export default async function RegisterPage() {
  const [user, classes] = await Promise.all([
    getCurrentUser(),
    getCachedClasses(),
  ]);
  if (user) {
    redirect(getHomePathForRole(user.role));
  }

  return <RegisterForm classes={classes} />;
}
