// One place for the public site's address and brand facts, used by metadata, the sitemap,
// robots.txt, llms.txt and structured data. Set SITE_URL (e.g. https://3sixty.app) once a
// custom domain is live; until then Vercel's production address is used.
export const SITE_URL = (
  process.env.SITE_URL ||
  process.env.APP_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

export const BRAND = {
  name: "3sixty",
  tagline: "AI job search with real CV experts",
  description:
    "3sixty is an AI job search service. Upload your CV and it scans the hiring market around the clock, scores live openings against your experience, helps you apply, and has real CV experts rewrite your CV for applicant tracking systems (ATS) within 24 hours.",
  logo: "/brand/3sixty-icon.png",
};

export const abs = (path = "/") => SITE_URL + (path.startsWith("/") ? path : "/" + path);

/** JSON-LD as a script tag body, with "<" escaped so content can't break out of the tag. */
export const ld = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
