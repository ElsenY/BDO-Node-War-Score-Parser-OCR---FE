import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Vinext evaluates multipart POSTs as potential progressive Server Actions
    // before dispatching App Router route handlers. Leave room above the app's
    // 15 MiB combined file limit for multipart boundaries and headers.
    serverActions: {
      bodySizeLimit: "16mb",
    },
  },
};

export default nextConfig;
