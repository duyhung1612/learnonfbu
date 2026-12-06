import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["mammoth", "exceljs", "bcryptjs"],
};

export default nextConfig;
