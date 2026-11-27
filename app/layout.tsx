import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "3sixty · Opportunity radar",
  description: "A private scouting workspace for web and design opportunities.",
  icons: { icon: "/favicon.svg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
