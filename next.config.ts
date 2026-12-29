import type { NextConfig } from "next";
import { buildContentSecurityPolicy } from "./src/lib/security-csp";

const cspDirectives = buildContentSecurityPolicy();

const PRISMA_UNUSED_TRACE_EXCLUDES = [
  "./.agents/**",
  "./word/**",
  "./scripts/**",
  "./security-audit/**",
  "./.uploads/**",
  "./backups/**",
  "./node_modules/@prisma/client/runtime/query_engine_bg.*",
  "./node_modules/@prisma/client/runtime/query_compiler_bg.*",
  "./node_modules/@prisma/client/runtime/binary.*",
  "./node_modules/@prisma/client/runtime/client.*",
  "./node_modules/@prisma/client/runtime/wasm-*",
  "./node_modules/@prisma/client/runtime/edge*",
  "./node_modules/@prisma/client/runtime/react-native*",
  "./node_modules/@prisma/client/runtime/index-browser*",
  "./node_modules/@prisma/client/runtime/library.mjs",
  "./node_modules/@prisma/client/runtime/*.d.ts",
  "./node_modules/@prisma/client/runtime/*.d.mts",
  "./node_modules/@prisma/client/runtime/*.map",
  "./node_modules/.prisma/client/query_engine_bg.*",
  "./node_modules/.prisma/client/edge.*",
  "./node_modules/.prisma/client/wasm.*",
  "./node_modules/.prisma/client/wasm-*.mjs",
  "./node_modules/.prisma/client/index-browser.*",
  "./node_modules/.prisma/client/*.d.ts",
  "./node_modules/.prisma/client/*.tmp*",
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  enablePrerenderSourceMaps: false,
  compiler: {
    removeConsole:
      process.env.NODE_ENV === "production"
        ? { exclude: ["error"] }
        : false,
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2592000,
  },
  experimental: {
    optimizePackageImports: ["framer-motion", "lucide-react", "recharts"],
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
  serverExternalPackages: ["mammoth", "exceljs", "bcryptjs", "unpdf"],
  outputFileTracingExcludes: {
    "/*": PRISMA_UNUSED_TRACE_EXCLUDES,
    "next-server": PRISMA_UNUSED_TRACE_EXCLUDES,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: cspDirectives },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), display-capture=(), payment=(), usb=()",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-origin",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "off",
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none",
          },
        ],
      },
      // Cache lâu dài cho ảnh, sprite thú cưng, tệp mẫu công khai và icon tĩnh (không ảnh hưởng tệp đề thi riêng tư)
      {
        source: "/pets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=2592000, immutable",
          },
        ],
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=2592000",
          },
        ],
      },
      {
        source: "/templates/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=2592000",
          },
        ],
      },
      // Giữ no-store cho toàn bộ API dữ liệu riêng tư, tệp bài kiểm tra (/api/files, /api/audio, /api/question-image), bill và auth.
      // Chỉ loại trừ /api/public/exam-cover/, /api/public/leaderboard (CDN cache công khai)
      // và /api/learning-resources/[id]/media/[assetId] (Route Handler tự gắn Cache-Control: private, max-age=300
      // để sinh viên lật qua lại các slide không gọi lặp API/Fluid CPU).
      {
        source:
          "/api/((?!public/exam-cover/|public/leaderboard$|learning-resources/[^/]+/media/).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate",
          },
          { key: "Pragma", value: "no-cache" },
        ],
      },
    ];
  },
};

export default nextConfig;
