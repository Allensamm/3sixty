import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the dev-only badge away from the app's bottom-left account menu.
  devIndicators: { position: "bottom-right" },
  // The CV Studio renders PDFs on the server with react-pdf, which must load from node_modules as-is.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Earlier names: /app is now /jobs (job seekers), /desk is now /gigs (freelance leads).
  // Query strings carry over, so old notification links still open the right view.
  async redirects() {
    return [
      { source: "/app", destination: "/jobs", permanent: true },
      { source: "/desk", destination: "/gigs", permanent: true },
    ];
  },
};

export default nextConfig;
