import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The card shown when any 3sixty link is shared (LinkedIn, X, WhatsApp, Slack…).
export const alt = "3sixty: AI job search with real CV experts";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const [bold, regular] = await Promise.all([
    readFile(join(process.cwd(), "public/geist-bold.ttf")),
    readFile(join(process.cwd(), "public/geist-regular.ttf")),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "radial-gradient(circle at 85% 20%, rgba(115,237,175,.22), transparent 45%), #06080a", color: "#e8edf0", fontFamily: "Geist" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 58, height: 58, borderRadius: 999, border: "5px solid #73edaf", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 16, height: 16, borderRadius: 999, background: "#73edaf" }} />
          </div>
          <div style={{ display: "flex", fontSize: 46, fontWeight: 700 }}><span>3</span><span style={{ color: "#9fd8ff" }}>sixty</span></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ fontSize: 70, fontWeight: 700, lineHeight: 1.08, letterSpacing: -2, maxWidth: 1060 }}>Live roles matched to your CV, and real experts on it.</div>
          <div style={{ fontSize: 32, color: "#9aa7ad" }}>ATS check for every job · tailored applications · 10 days free</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Geist", data: bold, weight: 700 }, { name: "Geist", data: regular, weight: 400 }] },
  );
}
