import type { MetadataRoute } from "next";

function resolveSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://learnonfbu.vercel.app";
  return raw.replace(/\/+$/, "");
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolveSiteBaseUrl();

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/admin/",
        "/teacher/",
        "/student/",
        "/account/",
        "/profile/",
        "/leaderboard/",
        "/feedback/",
        "/media/",
        "/forbidden",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
