import { Role } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { NavbarClient } from "./NavbarClient";

export interface NavbarUser {
  id?: string;
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
  avatarUrl?: string | null;
  currentStreak?: number;
}

export async function Navbar({ user }: { user: NavbarUser | null }) {
  let dueReviewCount = 0;
  if (user?.role === "STUDENT" && user.id) {
    dueReviewCount = await prisma.reviewCard
      .count({
        where: {
          userId: user.id,
          nextReviewAt: { lte: new Date() },
        },
      })
      .catch(() => 0);
  }

  return <NavbarClient user={user} dueReviewCount={dueReviewCount} />;
}
