import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    "/api/papers/[paperId]/file": ["./storage/papers/**"],
  },
  async rewrites() {
    return [
      {
        source: "/__/auth/:path*",
        destination: "https://jauhar-xm-pre.firebaseapp.com/__/auth/:path*",
      },
      {
        source: "/__/firebase/:path*",
        destination: "https://jauhar-xm-pre.firebaseapp.com/__/firebase/:path*",
      },
    ];
  },
};

export default nextConfig;
