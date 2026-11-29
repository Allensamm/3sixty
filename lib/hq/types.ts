export type User = {
  id: string;
  email: string;
  name: string;
  pass_hash: string;
  created: number;
  trial_ends: number;
  plan: string;
  plan_tier: string | null;
  plan_until: number;
  plan_reminded: number;
  last_seen: number;
  last_login: number;
  logins: number;
  email_verified: number;
  stripe_customer: string | null;
  autopilot: boolean;
  autopilot_min: number;
  daily_cap: number;
  email_apply: boolean;
  digest: boolean;
  agent_run: number;
  agent_cursor: number;
};

export type Experience = {
  title: string;
  company: string;
  location: string;
  start: string;
  end: string;
  bullets: string[];
};
export type Profile = {
  name: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  links: string[];
  summary: string;
  years: number;
  seniority: "entry" | "mid" | "senior" | "lead" | "executive";
  targetTitles: string[];
  skills: string[];
  industries: string[];
  locations: string[];
  workMode: "remote" | "hybrid" | "onsite" | "any";
  experience: Experience[];
  education: { school: string; degree: string; year: string }[];
  certifications: string[];
};

export type Role = {
  id: string;
  company_id: string;
  company: string;
  title: string;
  location: string;
  remote: boolean;
  department: string;
  kind: string;
  url: string;
  apply_url: string;
  detail: string;
  contact_email: string | null;
  salary: string;
  posted: number;
  seen: number;
  updated: number;
  open: boolean;
};

export type Match = Role & {
  score: number;
  reasons: string[];
  delivered: number | null;
  status: "new" | "saved" | "dismissed" | "applied";
  application: string | null;
  perfect?: boolean;
  verified?: number | null;
};

export type ResumeDoc = {
  name: string;
  headline: string;
  contact: string[];
  summary: string;
  highlights: string[];
  skills: { group: string; items: string[] }[];
  experience: Experience[];
  education: { school: string; degree: string; year: string }[];
  certifications: string[];
  coaching: string[];
};

export type Activity = {
  id: string;
  kind:
    | "agent"
    | "match"
    | "strong"
    | "applied"
    | "resume"
    | "signal"
    | "system"
    | "scan";
  title: string;
  body: string;
  link: string;
  created: number;
  read: boolean;
};

export type Application = {
  id: string;
  role_id: string;
  title: string;
  company: string;
  url: string;
  status:
    | "prepared"
    | "sent"
    | "submitted"
    | "interview"
    | "offer"
    | "rejected";
  method: "email" | "portal";
  resume_id: string | null;
  cover_letter: string;
  by_agent: boolean;
  created: number;
  updated: number;
};

export type Signal = {
  id: string;
  service_id: string;
  source: string;
  author: string;
  url: string;
  text: string;
  posted: number;
  created: number;
  status: "new" | "contacted" | "dismissed";
};
