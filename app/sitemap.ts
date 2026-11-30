import type { MetadataRoute } from "next";
import { CHECKER, PAGES, pathOf } from "@/lib/hq/content";
import { abs } from "@/lib/hq/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const latest = PAGES.map((p) => p.updated).sort().at(-1)!;
  return [
    { url: abs("/"), lastModified: latest, changeFrequency: "daily", priority: 1 },
    { url: abs(CHECKER), lastModified: latest, changeFrequency: "monthly", priority: 0.9 },
    { url: abs("/resources"), lastModified: latest, changeFrequency: "weekly", priority: 0.7 },
    { url: abs("/signup"), changeFrequency: "yearly", priority: 0.5 },
    ...PAGES.map((p) => ({
      url: abs(pathOf(p)),
      lastModified: p.updated,
      changeFrequency: "monthly" as const,
      priority: p.kind === "features" ? 0.8 : p.kind === "compare" ? 0.8 : 0.7,
    })),
  ];
}
