import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { buildUnreadFeedbackReplyWhere } from "@/lib/feedback-notifications";

/**
 * Deduplicate per-request DB counts shared between RootLayout, Navbar, and page components.
 * Strictly scoped to a single request lifecycle (never shared across users).
 */
export const getReqUnreadFeedbackReplyCount = cache(
  async (userId: string): Promise<number> => {
    return prisma.feedbackReport
      .count({ where: buildUnreadFeedbackReplyWhere(userId) })
      .catch(() => 0);
  }
);

export const getReqUserDiligenceSum = cache(
  async (userId: string): Promise<number> => {
    const agg = await prisma.diligenceLog
      .aggregate({
        where: { userId },
        _sum: { points: true },
      })
      .catch(() => ({ _sum: { points: 0 } }));
    return agg._sum.points ?? 0;
  }
);
