import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: process.env.DEV_ALLOWED_ORIGIN
    ? [process.env.DEV_ALLOWED_ORIGIN]
    : [],
  async rewrites() {
    const configured = process.env.NEXT_PUBLIC_API_URL;
    if (configured?.startsWith("/")) return [];
    const api = configured?.replace(/\/$/, "") || "http://127.0.0.1:8000";
    const paths = ["network", "agents", "community/:path*", "auth/:action", "orders/:path*", "studio/:action"];
    return [
      {
        source: "/.well-known/stellar.toml",
        destination: new URL("/.well-known/stellar.toml", api).href,
      },
      ...paths.map((path) => ({
        source: `/api/${path}`,
        destination: `${api}/${path}`,
      })),
    ];
  },
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
