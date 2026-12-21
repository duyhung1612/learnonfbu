import { unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { getAppSettings } from "@/lib/app-settings";
import { getActiveSaleBatch } from "@/lib/batch-queries";
import {
  formatClassDisplayName,
  resolveClassMaterialPrice,
} from "@/lib/class-materials";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
import { getConfiguredSenderEmail } from "@/lib/email-utils";
import { buildPageMetadata } from "@/lib/seo";
import { RegisterForm } from "@/components/RegisterForm";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Đăng ký tài khoản sinh viên",
  description:
    "Đăng ký tài khoản sinh viên trên Learn on FBU, chọn lớp học và gửi yêu cầu tham gia lớp ôn tập tiếng Anh trực tuyến.",
  canonicalPath: "/register",
  keywords: ["đăng ký Learn on FBU", "đăng ký lớp tiếng Anh FBU"],
});

const getCachedClasses = unstable_cache(
  async () => {
    const [classes, activeBatch] = await Promise.all([
      prisma.class.findMany({
        where: {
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
          maxCapacity: true,
          isOpen: true,
          materialPrice: true,
          _count: {
            select: {
              enrollments: {
                where: {
                  approvalStatus: "APPROVED",
                  student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
                },
              },
            },
          },
        },
      }),
      getActiveSaleBatch(),
    ]);
    return classes.map((c) => ({
      id: c.id,
      code: c.code,
      name: formatClassDisplayName(c.name, c.code),
      maxCapacity: c.maxCapacity,
      isOpen: c.isOpen,
      studentCount: c._count.enrollments,
      materialPrice: resolveClassMaterialPrice(
        c.materialPrice,
        activeBatch.singleModulePrice
      ),
    }));
  },
  ["register-class-options-v4"],
  {
    revalidate: CACHE_TTL_SECONDS.registerClasses,
    tags: [
      CACHE_TAGS.registerClasses,
      CACHE_TAGS.publicClasses,
      CACHE_TAGS.homePublic,
      CACHE_TAGS.saleBatches,
    ],
  }
);

export default async function RegisterPage() {
  const [user, cachedClasses, liveBatch, liveClassState, settings] =
    await Promise.all([
      getCurrentUser(),
      getCachedClasses(),
      getActiveSaleBatch(),
      prisma.class
        .findMany({
          select: { id: true, isOpen: true, materialPrice: true },
        })
        .catch(() => null),
      getAppSettings(),
    ]);
  if (user) {
    redirect(getHomePathForRole(user.role));
  }

  const liveMap = liveClassState
    ? new Map(liveClassState.map((c) => [c.id, c]))
    : null;
  const classes = cachedClasses.map((cls) => {
    const live = liveMap?.get(cls.id);
    return {
      ...cls,
      isOpen: live ? live.isOpen : cls.isOpen,
      materialPrice: live
        ? resolveClassMaterialPrice(
            live.materialPrice,
            liveBatch.singleModulePrice
          )
        : cls.materialPrice,
    };
  });

  return (
    <RegisterForm
      classes={classes}
      supportZaloPhone={settings.supportZaloPhone}
      senderEmail={getConfiguredSenderEmail()}
    />
  );
}
