import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// DHCP can change the LAN address between dev sessions. Allow only addresses
// assigned to this machine, never a wildcard covering the whole subnet.
function devOrigins() {
  const origins = new Set(["127.0.0.1"]);
  const configured = process.env.DEV_ALLOWED_ORIGIN?.trim();
  if (configured) origins.add(configured);
  for (const entries of Object.values(networkInterfaces())) {
    for (const { family, address } of entries ?? []) {
      if (
        family === "IPv4" &&
        /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address)
      ) {
        origins.add(address);
      }
    }
  }
  return [...origins];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: process.env.NODE_ENV === "development" ? devOrigins() : [],
  async rewrites() {
    const configured = process.env.NEXT_PUBLIC_API_URL;
    if (configured?.startsWith("/")) return [];
    const api = configured?.replace(/\/$/, "") || "http://127.0.0.1:8000";
    const paths = [
      "network",
      "agents/:path*",
      "dashboard/:path*",
      "preferences",
      "workflows/:path*",
      "workflow-runs/:path*",
      "playground/:path*",
      "community/:path*",
      "auth/:action",
      "orders/:path*",
      "studio/:action",
    ];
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
