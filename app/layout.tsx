import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BRAND, SITE_URL } from "@/lib/hq/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "3sixty · AI job search with real CV experts",
  description: BRAND.description,
  applicationName: BRAND.name,
  icons: { icon: "/favicon.svg", apple: "/brand/3sixty-icon.png" },
  openGraph: {
    siteName: BRAND.name,
    title: "3sixty · AI job search with real CV experts",
    description: "Live roles matched to your CV, an ATS check for each one, and real experts on your CV. 10 days free.",
    type: "website",
    locale: "en_US",
  },
  twitter: { card: "summary_large_image" },
  // Search console ownership checks: set these env vars to the codes Google and Bing give you.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
};
export const viewport: Viewport = { themeColor: "#06080a" };
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
