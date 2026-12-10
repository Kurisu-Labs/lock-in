import type { NextConfig } from "next";

// The console calls Learn's partner API through this origin, so the session cookie stays
// first-party and the Protocol app never holds database credentials.
const apiOrigin = process.env.LOCKIN_API_ORIGIN?.trim().replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    if (!apiOrigin) return [];
    return [
      {
        source: "/v1/admin/:path*",
        destination: `${apiOrigin}/v1/admin/:path*`,
      },
      {
        source: "/v1/partner/:path*",
        destination: `${apiOrigin}/v1/partner/:path*`,
      },
    ];
  },
};

export default nextConfig;
