import type { MetadataRoute } from "next";
import { resolveSiteBaseUrl } from "@/lib/seo";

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
