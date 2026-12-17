import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    "/api/papers/[paperId]/file": ["./storage/papers/**"],
  },
};

export default nextConfig;
