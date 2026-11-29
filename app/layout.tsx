import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "3sixty · Your AI headhunter",
  description:
    "3sixty reads your CV, watches 500+ company career pages around the clock, matches you to the roles worth your time, has a real recruiter rework your CV within 24 hours, and applies for you.",
  icons: { icon: "/favicon.svg" },
  openGraph: {
    title: "3sixty · Your AI headhunter",
    description: "Up to 100 hand-matched roles in your first 10 days. Free.",
    type: "website",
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
