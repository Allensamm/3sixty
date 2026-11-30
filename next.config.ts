import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the dev-only badge away from the app's bottom-left account menu.
  devIndicators: { position: "bottom-right" },
  // The CV Studio renders PDFs on the server with react-pdf, which must load from node_modules as-is.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Earlier name: /app is now /jobs (job seekers). /desk is the admin lead desk, /gigs the free Gig Desk.
  // Query strings carry over, so old notification links still open the right view.
  // Don't advertise the framework to attackers.
  poweredByHeader: false,
  async headers() {
    const csp = [
      "default-src 'self'",
      // Next.js hydration needs inline scripts; no third-party script origins are allowed.
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      // The lead desk listens to Bluesky's public post stream.
      "connect-src 'self' wss://jetstream1.us-east.bsky.network",
      "worker-src 'self' blob:",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "upgrade-insecure-requests",
    ].join("; ");
    return [
      // Pages get the page policy. API responses set their own, stricter one (downloads are
      // served with "sandbox; default-src 'none'", which this must not overwrite).
      { source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] },
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [{
        source: "/", has: [{ type: "header", key: "x-webhook-signature" }], destination: "/api/grey",
      }],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    return [
      { source: "/app", destination: "/jobs", permanent: true },
      { source: "/payments", destination: "/jobs?view=billing", permanent: false },
    ];
  },
};

export default nextConfig;
