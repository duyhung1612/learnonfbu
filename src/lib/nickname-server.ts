import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";

export const getCachedStaffIdentifiers = unstable_cache(
  async () => {
    return prisma.user.findMany({
      where: {
        role: { in: ["TEACHER", "ADMIN"] },
      },
      select: {
        fullName: true,
        username: true,
      },
    });
  },
  ["nickname-staff-identifiers-v1"],
  {
    revalidate: 300,
  }
);

