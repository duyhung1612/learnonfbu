import type { Metadata } from "next";

export const SITE_NAME = "Learn on FBU";
export const DEFAULT_SITE_TITLE =
  "Learn on FBU — Ôn Tiếng Anh FBU Miễn Phí";
export const DEFAULT_SITE_DESCRIPTION =
  "Learn on FBU (learnonfbu) — web ôn tiếng Anh FBU miễn phí với các học phần Tiếng Anh 1, 2, 3, 4, 5, CNTT1, luyện đề trắc nghiệm, đọc, nghe và chấm điểm tự động.";
export const DEFAULT_SITE_KEYWORDS = [
  "Learn on FBU",
  "learnonfbu",
  "learn on fbu",
  "ôn tiếng Anh FBU",
  "ôn tập tiếng Anh FBU",
  "Tiếng Anh 1 FBU",
  "Tiếng Anh 2 FBU",
  "Tiếng Anh 3 FBU",
  "Tiếng Anh 4 FBU",
  "Tiếng Anh 5 FBU",
  "Tiếng Anh CNTT1 FBU",
  "trắc nghiệm tiếng Anh FBU",
];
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
  /** Gắn noindex, follow cho trang tiện ích như đăng nhập hoặc quên mật khẩu */
  noIndex?: boolean;
};

export function buildPageMetadata({
  title,
  absoluteTitle = false,
  description,
  canonicalPath,
  keywords,
  noIndex = false,
}: PageSeoInput): Metadata {
  const fullTitle = absoluteTitle ? title : `${title} — ${SITE_NAME}`;
  const normalizedPath = canonicalPath.startsWith("/")
    ? canonicalPath
    : `/${canonicalPath}`;

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
    ...(noIndex
      ? {
          robots: {
            index: false,
            follow: true,
            googleBot: {
              index: false,
              follow: true,
            },
          },
        }
      : {}),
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
        alternateName: [
          "learnonfbu",
          "Ôn Tiếng Anh FBU",
          "Hệ thống Ôn tập & Kiểm tra Tiếng Anh FBU",
        ],
        url: `${baseUrl}/`,
        logo: {
          "@type": "ImageObject",
          url: `${baseUrl}${LOGO_IMAGE_PATH}`,
        },
      },
      {
        "@type": "WebSite",
        "@id": `${baseUrl}/#website`,
        name: SITE_NAME,
        alternateName: [
          "learnonfbu",
          DEFAULT_SITE_TITLE,
          "Ôn Tiếng Anh FBU",
        ],
        url: `${baseUrl}/`,
        inLanguage: "vi-VN",
        description: DEFAULT_SITE_DESCRIPTION,
        publisher: {
          "@id": `${baseUrl}/#organization`,
        },
      },
    ],
  };
}
