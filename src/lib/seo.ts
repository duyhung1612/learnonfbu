import type { Metadata } from "next";

export const SITE_NAME = "Learn on FBU";
export const DEFAULT_SITE_TITLE =
  "Learn on FBU — Hệ thống Ôn tập & Kiểm tra Tiếng Anh";
export const DEFAULT_SITE_DESCRIPTION =
  "Nền tảng ôn tập, luyện thi và tạo bài kiểm tra tiếng Anh tự động từ tài liệu Word, Excel, PDF, PowerPoint dành cho giảng viên và sinh viên FBU.";
export const OG_IMAGE_PATH = "/images/og-learn-on-fbu.png?v=2";
export const LOGO_IMAGE_PATH = "/images/learn-english-logo.jpg";

export function resolveSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://learnonfbu.vercel.app";
  return raw.replace(/\/+$/, "");
}

export const DEFAULT_SOCIAL_IMAGES = [
  {
    url: OG_IMAGE_PATH,
    width: 1200,
    height: 630,
    type: "image/png",
    alt: DEFAULT_SITE_TITLE,
  },
];

type PageSeoInput = {
  /** Tiêu đề hiển thị trên Google và tab trình duyệt */
  title: string;
  /** Dùng nguyên văn tiêu đề, không tự động nối thêm "— Learn on FBU" */
  absoluteTitle?: boolean;
  description: string;
  /** Đường dẫn tương đối chuẩn hóa bắt đầu bằng "/" */
  canonicalPath: string;
  keywords?: string[];
};

export function buildPageMetadata({
  title,
  absoluteTitle = false,
  description,
  canonicalPath,
  keywords,
}: PageSeoInput): Metadata {
  const fullTitle = absoluteTitle ? title : `${title} — ${SITE_NAME}`;
  const normalizedPath = canonicalPath.startsWith("/")
    ? canonicalPath
    : `/${canonicalPath}`;

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
    alternates: {
      canonical: normalizedPath,
    },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      url: normalizedPath,
      images: [
        {
          url: OG_IMAGE_PATH,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: fullTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [OG_IMAGE_PATH],
    },
  };
}

export function buildSiteJsonLd() {
  const baseUrl = resolveSiteBaseUrl();

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "EducationalOrganization",
        "@id": `${baseUrl}/#organization`,
        name: SITE_NAME,
        alternateName: "Hệ thống Ôn tập & Kiểm tra Tiếng Anh FBU",
        url: baseUrl,
        logo: {
          "@type": "ImageObject",
          url: `${baseUrl}${LOGO_IMAGE_PATH}`,
        },
      },
      {
        "@type": "WebSite",
        "@id": `${baseUrl}/#website`,
        name: SITE_NAME,
        alternateName: DEFAULT_SITE_TITLE,
        url: baseUrl,
        inLanguage: "vi",
        description: DEFAULT_SITE_DESCRIPTION,
        publisher: {
          "@id": `${baseUrl}/#organization`,
        },
      },
    ],
  };
}
