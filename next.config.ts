import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the dev-only badge away from the app's bottom-left account menu.
  devIndicators: { position: "bottom-right" },
  // The CV Studio renders PDFs on the server with react-pdf, which must load from node_modules as-is.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Earlier name: /app is now /jobs (job seekers). /desk is the admin lead desk, /gigs the free Gig Desk.
  // Query strings carry over, so old notification links still open the right view.
  async redirects() {
    return [
      { source: "/app", destination: "/jobs", permanent: true },
    ];
  },
};

export default nextConfig;
