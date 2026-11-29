// The three paid plans and the free trial. Prices, limits and the benefits shown
// on the landing page and billing screen all come from here.
export type TierId = "hunter" | "headhunter" | "executive";
export type Limits = {
  /** Matched roles delivered per day (the trial is paced separately: up to 100 over 10 days). */
  matchesPerDay: number;
  /** Applications autopilot may prepare or send per day. */
  autopilotPerDay: number;
  /** Expert (human) CV reviews per 30 days. */
  reviewsPerMonth: number;
  /** Promised turnaround for an expert review. */
  reviewHours: number;
  /** Freelance services watched for signals. */
  services: number;
  /** CVs 3sixty tailors by hand for a specific job, per 30 days. */
  tailorsPerMonth: number;
  /** LinkedIn profile reviews per 30 days (rewrite included when linkedinRewrite). */
  linkedinPerMonth: number;
  linkedinRewrite: boolean;
  /** 1:1 career calls per 30 days. */
  callsPerMonth: number;
  /** Interview prep notes, requested automatically for every interview. */
  interviewPrep: boolean;
  /** Sweep order: higher goes first. */
  priority: number;
};
export type Tier = Limits & {
  id: TierId;
  name: string;
  price: number;
  tagline: string;
  featured?: boolean;
  benefits: string[];
};

export const TIERS: Tier[] = [
  {
    id: "hunter",
    name: "Launch",
    price: 50,
    tagline: "3sixty, scanning the market for you",
    matchesPerDay: 20,
    autopilotPerDay: 5,
    reviewsPerMonth: 1,
    reviewHours: 48,
    services: 1,
    tailorsPerMonth: 0, linkedinPerMonth: 0, linkedinRewrite: false, callsPerMonth: 0, interviewPrep: false, priority: 1,
    benefits: [
      "The hiring market scanned for you around the clock",
      "Up to 20 hand-scored matches a day, with the reasons",
      "Autopilot: 5 tailored applications a day",
      "Tailored cover letter for every application",
      "1 expert CV review by 3sixty each month (48-hour turnaround)",
      "Application tracker, instant alerts and desktop notifications",
      "Service signals for 1 freelance service",
    ],
  },
  {
    id: "headhunter",
    name: "Orbit",
    price: 100,
    tagline: "3sixty in your corner, every month",
    featured: true,
    matchesPerDay: 60,
    autopilotPerDay: 15,
    reviewsPerMonth: 2,
    reviewHours: 24,
    services: 3,
    tailorsPerMonth: 2, linkedinPerMonth: 1, linkedinRewrite: false, callsPerMonth: 0, interviewPrep: false, priority: 2,
    benefits: [
      "Everything in Launch",
      "Up to 60 matches a day, swept with priority",
      "Autopilot: 15 tailored applications a day",
      "2 expert CV reviews a month, back within 24 hours",
      "3sixty tailors your CV for 2 specific jobs a month",
      "LinkedIn profile review by 3sixty",
      "Service signals for 3 freelance services",
    ],
  },
  {
    id: "executive",
    name: "Full 360",
    price: 120,
    tagline: "White-glove: unlimited reviews and a 1:1 career call",
    matchesPerDay: 1000,
    autopilotPerDay: 25,
    reviewsPerMonth: 1000,
    reviewHours: 12,
    services: 5,
    tailorsPerMonth: 5, linkedinPerMonth: 1, linkedinRewrite: true, callsPerMonth: 1, interviewPrep: true, priority: 3,
    benefits: [
      "Everything in Orbit",
      "Unlimited matches, first in line on every sweep",
      "Autopilot: 25 tailored applications a day",
      "Unlimited expert CV reviews, back within 12 hours",
      "3sixty tailors your CV for 5 specific jobs a month",
      "LinkedIn profile review and rewrite",
      "Monthly 30-minute 1:1 career call with 3sixty",
      "Interview prep notes for every interview you land",
      "Service signals for 5 freelance services",
    ],
  },
];

export const TRIAL: Limits & { name: string } = {
  name: "Launch free trial",
  matchesPerDay: 100,
  autopilotPerDay: 5,
  reviewsPerMonth: 1,
  reviewHours: 24,
  services: 1,
  tailorsPerMonth: 0, linkedinPerMonth: 0, linkedinRewrite: false, callsPerMonth: 0, interviewPrep: false, priority: 0,
};

export const tierById = (id: string | null | undefined) => TIERS.find((t) => t.id === id) ?? null;
export const PLAN_DAYS = 30;
