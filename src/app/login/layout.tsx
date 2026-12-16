import type { ReactNode } from "react";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Đăng nhập tài khoản",
  description:
    "Đăng nhập hệ thống Learn on FBU dành cho sinh viên và giảng viên để vào lớp học, làm bài kiểm tra tiếng Anh và xem điểm.",
  canonicalPath: "/login",
  keywords: ["đăng nhập Learn on FBU", "tài khoản sinh viên FBU"],
  noIndex: true,
});

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
