import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "./cache-tags";
import {
  formatClassDisplayName,
  resolveClassMaterialPrice,
} from "./class-materials";
import { getActiveSaleBatch } from "./batch-queries";
import type { SupportClassOption } from "./cskh";

const fetchCachedSupportClasses = unstable_cache(
  async (): Promise<SupportClassOption[]> => {
    const [rows, activeBatch] = await Promise.all([
      prisma.class.findMany({
        where: {
          isOpen: true,
          OR: [
            { materials: { some: { isVisible: true } } },
            {
              examAssignments: {
                some: {
                  exam: {
                    deletedAt: null,
                    status: { in: ["PUBLISHED", "CLOSED"] },
                  },
                },
              },
            },
          ],
        },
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
      }),
      getActiveSaleBatch(),
    ]);
    return rows.map((row) => ({
      ...row,
      name: formatClassDisplayName(row.name, row.code),
      materialPrice: resolveClassMaterialPrice(
        row.materialPrice,
        activeBatch.singleModulePrice
      ),
    }));
  },
  ["support-class-options-v4"],
  {
    revalidate: CACHE_TTL_SECONDS.publicClasses,
    tags: [CACHE_TAGS.publicClasses, CACHE_TAGS.homePublic, CACHE_TAGS.saleBatches],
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
