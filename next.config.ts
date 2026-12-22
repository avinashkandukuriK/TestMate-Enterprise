import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingExcludes: {
    "/*": ["./.testmate/**/*", "./.env*", "./test-results/**/*", "./docs/**/*"],
  },
};

export default nextConfig;
