import { unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import { getAppSettings } from "@/lib/app-settings";
import { getCurrentUser, getHomePathForRole } from "@/lib/auth/session";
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
    const classes = await prisma.class.findMany({
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        maxCapacity: true,
        isOpen: true,
        enrollments: {
          where: {
            studentOrder: { not: null },
            student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
          },
          select: { studentOrder: true },
          orderBy: { studentOrder: "asc" },
        },
        _count: {
          select: {
            enrollments: {
              where: {
                student: { role: "STUDENT", status: "ACTIVE", isTestAccount: false },
              },
            },
          },
        },
      },
    });
    return classes.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      maxCapacity: c.maxCapacity,
      isOpen: c.isOpen,
      studentCount: c._count.enrollments,
      takenOrders: c.enrollments
        .map((e) => e.studentOrder)
        .filter((n): n is number => typeof n === "number"),
    }));
  },
  ["register-class-options-v2"],
  {
    revalidate: CACHE_TTL_SECONDS.registerClasses,
    tags: [CACHE_TAGS.registerClasses],
  }
);

export default async function RegisterPage() {
  const [user, classes, settings] = await Promise.all([
    getCurrentUser(),
    getCachedClasses(),
    getAppSettings(),
  ]);
  if (user) {
    redirect(getHomePathForRole(user.role));
  }

  return (
    <RegisterForm
      classes={classes}
      supportZaloPhone={settings.supportZaloPhone}
    />
  );
}
