import type { MetadataRoute } from "next";
import { resolveSiteBaseUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolveSiteBaseUrl();
  const privateDisallow = [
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
  ];

  return {
    rules: [
      {
        userAgent: "Googlebot",
        allow: "/",
        disallow: privateDisallow,
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: privateDisallow,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
