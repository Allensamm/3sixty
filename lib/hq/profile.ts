import type { Profile, ResumeDoc, Role } from "./types";

const TITLES = [
  "software engineer", "senior software engineer", "frontend engineer", "front-end developer", "backend engineer",
  "back-end developer", "full stack developer", "full-stack engineer", "web developer", "web designer", "mobile engineer",
  "ios engineer", "android engineer", "devops engineer", "site reliability engineer", "platform engineer",
  "cloud engineer", "security engineer", "qa engineer", "test engineer", "data engineer", "data scientist",
  "data analyst", "machine learning engineer", "ai engineer", "analytics engineer", "solutions engineer",
  "solutions architect", "engineering manager", "technical lead", "cto", "product manager", "product owner",
  "product designer", "ux designer", "ui designer", "ux researcher", "graphic designer", "brand designer",
  "content designer", "motion designer", "creative director", "art director", "marketing manager",
  "growth marketer", "performance marketer", "seo specialist", "content marketer", "content writer",
  "copywriter", "social media manager", "community manager", "communications manager", "pr manager",
  "account executive", "sales manager", "business development manager", "sales development representative",
  "account manager", "customer success manager", "customer support specialist", "support engineer",
  "operations manager", "business operations", "project manager", "program manager", "scrum master",
  "business analyst", "financial analyst", "accountant", "finance manager", "controller", "bookkeeper",
  "recruiter", "technical recruiter", "talent acquisition", "hr manager", "people partner", "office manager",
  "executive assistant", "virtual assistant", "administrative assistant", "legal counsel", "paralegal",
  "compliance officer", "risk analyst", "supply chain manager", "logistics coordinator", "procurement manager",
  "nurse", "pharmacist", "doctor", "teacher", "instructional designer", "researcher", "consultant",
  "translator", "interpreter", "localization specialist", "localization manager", "localization project manager",
  "language quality assurance", "lqa specialist", "linguist", "language specialist", "editor", "proofreader",
  "reviewer", "transcriptionist", "subtitler", "technical writer", "content moderator",
  "chief of staff", "general manager", "country manager", "head of product", "head of engineering",
  "head of marketing", "head of sales", "vp engineering", "director of engineering",
];
const SKILLS = [
  "JavaScript", "TypeScript", "React", "Next.js", "Vue", "Angular", "Svelte", "Node.js", "Python", "Django",
  "Flask", "FastAPI", "Go", "Golang", "Rust", "Java", "Kotlin", "Swift", "Objective-C", "C#", ".NET", "C++",
  "PHP", "Laravel", "Ruby", "Rails", "Elixir", "Scala", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis",
  "GraphQL", "REST", "gRPC", "Kafka", "Spark", "Airflow", "dbt", "Snowflake", "BigQuery", "AWS", "GCP", "Azure",
  "Docker", "Kubernetes", "Terraform", "CI/CD", "Linux", "Git", "HTML", "CSS", "Tailwind", "Figma", "Sketch",
  "Adobe XD", "Photoshop", "Illustrator", "After Effects", "InDesign", "Webflow", "WordPress", "Shopify",
  "Squarespace", "Framer", "Prototyping", "Design systems", "User research", "Usability testing",
  "Wireframing", "Accessibility", "Machine learning", "Deep learning", "NLP", "LLM", "PyTorch", "TensorFlow",
  "Pandas", "NumPy", "R", "Tableau", "Power BI", "Looker", "Excel", "Google Analytics", "SEO", "SEM",
  "Google Ads", "Meta Ads", "Email marketing", "HubSpot", "Salesforce", "Marketo", "Content strategy",
  "Copywriting", "Social media", "Brand strategy", "Public relations", "B2B sales", "SaaS", "Negotiation",
  "Account management", "Lead generation", "Customer success", "Zendesk", "Intercom", "Jira", "Confluence",
  "Agile", "Scrum", "Kanban", "Project management", "Stakeholder management", "Product strategy", "Roadmapping",
  "A/B testing", "Financial modeling", "Budgeting", "Forecasting", "QuickBooks", "Xero", "IFRS", "GAAP",
  "Audit", "Payroll", "Recruiting", "Sourcing", "Onboarding", "Employee relations", "Compliance", "KYC", "AML",
  "Risk management", "Supply chain", "Logistics", "Procurement", "Operations", "Six Sigma", "Lean",
  "Leadership", "Mentoring", "Public speaking", "Training", "Teaching", "Research", "Data analysis",
  "Data visualization", "Statistics", "Security", "Penetration testing", "SOC 2", "ISO 27001", "Networking",
  "Fintech", "Payments", "E-commerce", "Healthcare", "Blockchain", "Solidity", "React Native", "Flutter",
];
const COUNTRIES = [
  "Nigeria", "Lagos", "Abuja", "Kenya", "Nairobi", "Ghana", "Accra", "South Africa", "Cape Town", "Johannesburg",
  "Egypt", "Cairo", "Rwanda", "Kigali", "United States", "USA", "New York", "San Francisco", "London",
  "United Kingdom", "UK", "Germany", "Berlin", "France", "Paris", "Netherlands", "Amsterdam", "Spain", "Madrid",
  "Barcelona", "Portugal", "Lisbon", "Ireland", "Dublin", "Canada", "Toronto", "Vancouver", "India", "Bangalore",
  "Bengaluru", "Mumbai", "Delhi", "Singapore", "Australia", "Sydney", "Melbourne", "UAE", "Dubai", "Brazil",
  "Mexico", "Poland", "Sweden", "Stockholm",
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, term: string) =>
  new RegExp("(?:^|[^a-z0-9+#.])" + esc(term.toLowerCase()) + "(?![a-z0-9+#])", "i").test(text);

export function heuristicProfile(text: string): Profile {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const lower = text.toLowerCase();
  const email = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] ?? "";
  const phone = text.match(/(?:\+?\d[\d\s().-]{8,}\d)/)?.[0]?.trim() ?? "";
  const ACR = /\b(Ux|Ui|Qa|Lqa|Seo|Sem|Hr|Pr|Cto|Vp|Ai|Ml|Ios|Sre)\b/gi;
  const name =
    lines.slice(0, 6).find((l) => /^[A-Za-zÀ-ÿ'’.-]+(?: [A-Za-zÀ-ÿ'’.-]+){1,3}$/.test(l) && !/curriculum|resume|cv/i.test(l)) ?? "";
  const links = [...new Set(text.match(/(?:https?:\/\/|www\.)[^\s,)]+|(?:linkedin|github)\.com\/[^\s,)]+/gi) ?? [])].slice(0, 5);
  const head = lower.slice(0, 2500);
  const titles = TITLES.map((t) => ({ t, at: head.indexOf(t), any: has(lower, t) }))
    .filter((x) => x.any)
    .sort((a, b) => (a.at < 0 ? 1e9 : a.at) - (b.at < 0 ? 1e9 : b.at))
    .map((x) => x.t.replace(/\b\w/g, (c) => c.toUpperCase()).replace(ACR, (a) => (a.toLowerCase() === "ios" ? "iOS" : a.toUpperCase())))
    .slice(0, 6);
  const skills = SKILLS.filter((s) => has(lower, s)).slice(0, 30);
  const years = [...text.matchAll(/\b(19[89]\d|20[0-3]\d)\b/g)].map((m) => +m[1]);
  const now = new Date().getFullYear();
  const span = years.length ? Math.max(0, Math.min(40, now - Math.min(...years.filter((y) => y >= now - 40)))) : 0;
  // An explicit "7 years" beats the span between the earliest and latest dates.
  const stated = Number(text.match(/\b(\d{1,2})\+?\s*(?:years|yrs)\b/i)?.[1]);
  const exp = stated > 0 && stated < 50 ? stated : /present|current|now/i.test(text) ? span : Math.max(0, span - 1);
  const top = lines.slice(0, 4).join(" ").toLowerCase();
  const seniority: Profile["seniority"] =
    /\b(chief|vp|vice president|director|head of)\b/.test(top) ? "executive"
      : /\b(lead|principal|staff)\b/.test(top) ? "lead"
        : /\bsenior\b/.test(top) ? "senior"
          : /\b(junior|graduate|intern)\b/.test(top) ? "entry"
            : exp >= 10 ? "lead" : exp >= 5 ? "senior" : exp >= 2 ? "mid" : "entry";
  // The summary is the paragraph under a Profile/Summary heading, else the first prose line.
  const hi = lines.findIndex((l) => /^(professional )?(profile|summary|about( me)?|objective)\b:?$/i.test(l));
  const prose = (l: string) => l.length > 80 && /[a-z]{3,} [a-z]{3,}/.test(l) && !/@|\+\d/.test(l);
  const summary = (hi >= 0 ? lines.slice(hi + 1).find(prose) : lines.find(prose)) ?? "";
  const locations = COUNTRIES.filter((c) => has(head, c)).slice(0, 4);
  // A headline like "TRANSLATOR | LQA | EDITOR & REVIEWER" lists several targets: split it.
  const titleCase = (t: string) =>
    (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s–-])\w/g, (c) => c.toUpperCase()) : t).replace(ACR, (x) => x.toUpperCase());
  const headLine = lines.slice(0, 4).find((l) => /[|·•/]/.test(l) && !/@|\d{4}|http/.test(l) && l.length < 140) ?? "";
  const parts = headLine.split(/\s*[|·•/]\s*|\s+&\s+/).map((x) => titleCase(x.trim())).filter((x) => x.length > 2 && x.length < 60);
  const seen = new Set(parts.map((x) => x.toLowerCase()));
  titles.splice(0, titles.length, ...[...parts, ...titles.filter((t) => !seen.has(t.toLowerCase()))].slice(0, 8));
  return {
    name: titleCase(name), headline: headLine ? titleCase(headLine) : titles[0] || lines[1]?.slice(0, 80) || "", email, phone,
    location: locations[0] || "", links,
    summary: summary.slice(0, 600),
    years: exp, seniority, targetTitles: titles.length ? titles : [], skills,
    industries: [], locations, workMode: /\bremote\b/i.test(head) ? "remote" : "any",
    experience: [], education: [], certifications: [],
  };
}

export function templateResume(p: Profile, role: Role | null): ResumeDoc {
  const focus = role ? role.title : p.targetTitles[0] || p.headline;
  const relevant = role
    ? p.skills.filter((s) => has((role.title + " " + role.detail).toLowerCase(), s))
    : [];
  return {
    name: p.name || "Your Name",
    headline: role ? `${focus} candidate · ${p.headline}` : p.headline,
    contact: [p.email, p.phone, p.location, ...p.links].filter(Boolean),
    summary:
      p.summary ||
      `${p.headline} with ${p.years || "several"} years of experience. [Add one sentence on your biggest result and one on what you want next.]`,
    highlights: [
      "[Your biggest measurable win: what you did, for whom, and the result in numbers]",
      "[A second result that proves you can do the target role]",
    ],
    skills: [
      ...(relevant.length ? [{ group: "Most relevant to this role", items: relevant }] : []),
      { group: "Core skills", items: p.skills.filter((s) => !relevant.includes(s)).slice(0, 18) },
    ],
    experience: p.experience,
    education: p.education,
    certifications: p.certifications,
    coaching: [
      "Connect an Anthropic API key to have the 3sixty writer rewrite every bullet as action → scope → result.",
      "Replace each bracketed placeholder with a real figure from your work.",
      role ? `Mirror the posting's own words for ${role.title} where they honestly describe your experience.` : "Lead with the title you want next, not the one you had first.",
    ],
  };
}

export function templateCoverLetter(p: Profile, role: Role) {
  const proof = p.skills.filter((s) => has((role.title + " " + role.detail).toLowerCase(), s)).slice(0, 3);
  return `Dear ${role.company} hiring team,

I'm applying for the ${role.title} role. ${p.summary ? p.summary.split(/(?<=\.)\s/)[0] : `I'm a ${p.headline} with ${p.years} years of experience.`}

${proof.length ? `The role calls for ${proof.join(", ")}, which is the work I do every day.` : "The role lines up closely with the work I do every day."} I'd welcome the chance to show how I can contribute to ${role.company}.

My CV is attached. I'm happy to talk at a time that suits you.

Kind regards,
${p.name}${p.email ? "\n" + p.email : ""}${p.phone ? "\n" + p.phone : ""}`;
}
