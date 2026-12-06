import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "pg",
    "@anchor-lang/core",
    "@solana/spl-token",
    "@solana/web3.js",
  ],
};

export default nextConfig;
