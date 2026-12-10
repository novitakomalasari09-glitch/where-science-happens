import type { NextConfig } from "next";

// Empty values copied from .env.example (e.g. OPENAI_BASE_URL=) would otherwise break the AI SDK, which
// treats an empty base URL as invalid. Treat empty as "not set".
for (const key of ["OPENAI_BASE_URL", "OPENAI_API_KEY", "OPENAI_MODEL"]) {
  if (process.env[key] === "") delete process.env[key];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  // Hide the Next.js dev-only route indicator ("N" badge, bottom left). Production never shows it.
  devIndicators: false,
  // Next 16.3 + Vercel's adapter skips next-server.js.nft.json when standalone
  // is on; Vercel ignores standalone anyway. Keep it for Docker / self-host.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    turbopackMinify: false,
  },
};

export default nextConfig;
