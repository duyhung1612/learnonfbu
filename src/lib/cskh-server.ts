import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import type { SupportClassOption } from "./cskh";

const fetchCachedSupportClasses = unstable_cache(
  async (): Promise<SupportClassOption[]> => {
    const rows = await prisma.class.findMany({
      where: { isOpen: true },
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        isOpen: true,
        materialPurchaseEnabled: true,
        materialPrice: true,
        materialPaymentNote: true,
      },
    });
    return rows;
  },
  ["support-class-options"],
  { revalidate: 60, tags: ["classes", "home-public"] }
);

export async function getCachedSupportClassOptions(): Promise<
  SupportClassOption[]
> {
  try {
    return await fetchCachedSupportClasses();
  } catch {
    return [];
  }
}
