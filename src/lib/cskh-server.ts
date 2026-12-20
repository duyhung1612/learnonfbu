import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";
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
  ["support-class-options-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.publicClasses,
    tags: [CACHE_TAGS.publicClasses],
  }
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
