import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Allure reports open in a window that inherits this policy. They run inline
  // scripts and set a base URL, so leave script-src and base-uri out.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
  outputFileTracingExcludes: {
    "/*": ["./.testmate/**/*", "./.env*", "./test-results/**/*", "./docs/**/*"],
  },
};

export default nextConfig;
