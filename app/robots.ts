import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/hq/site";

// Public pages are open to every search engine and AI assistant (being cited by ChatGPT,
// Perplexity, Gemini, Claude and Copilot is the point of GEO). Signed-in areas and the API stay out.
const PRIVATE = ["/api/", "/jobs", "/admin", "/desk", "/gigs"];
const AI_BOTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User",
  "Google-Extended", "Applebot-Extended", "Bingbot", "CCBot", "meta-externalagent", "DuckAssistBot", "MistralAI-User",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_BOTS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
