import type { NextConfig } from "next";

/**
 * White-label: the owner's name is configured once, as OWNER_NAME.
 * Next only inlines NEXT_PUBLIC_* into client bundles, so we map the single
 * env var onto the prefixed names here. Restart the dev server after changing it.
 */
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The Docker image sets NEXT_OUTPUT=standalone to get a small, self-contained server
  // (`node server.js`). It is opt-in because `next start` (used by the e2e tests) doesn't work with it.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // The dev-only Next badge defaults to bottom-left, on top of the sidebar footer.
  devIndicators: { position: "bottom-right" },
  env: {
    NEXT_PUBLIC_OWNER_NAME: process.env.OWNER_NAME ?? process.env.NEXT_PUBLIC_OWNER_NAME ?? "",
    NEXT_PUBLIC_PRODUCT_NAME:
      process.env.PRODUCT_NAME ?? process.env.NEXT_PUBLIC_PRODUCT_NAME ?? "",
  },
};

export default nextConfig;
