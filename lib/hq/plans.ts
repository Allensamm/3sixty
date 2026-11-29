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
    name: "Hunter",
    price: 50,
    tagline: "Your agent, sweeping 517+ career pages for you",
    matchesPerDay: 20,
    autopilotPerDay: 5,
    reviewsPerMonth: 1,
    reviewHours: 48,
    services: 1,
    benefits: [
      "517+ company career pages swept for you around the clock",
      "Up to 20 hand-scored matches a day, with the reasons",
      "Autopilot: 5 tailored applications a day",
      "Tailored cover letter for every application",
      "1 expert CV review by a recruiter each month (48-hour turnaround)",
      "Application tracker, instant alerts and desktop notifications",
      "Service signals for 1 freelance service",
    ],
  },
  {
    id: "headhunter",
    name: "Headhunter",
    price: 100,
    tagline: "A recruiter in your corner, every month",
    featured: true,
    matchesPerDay: 60,
    autopilotPerDay: 15,
    reviewsPerMonth: 2,
    reviewHours: 24,
    services: 3,
    benefits: [
      "Everything in Hunter",
      "Up to 60 matches a day, swept with priority",
      "Autopilot: 15 tailored applications a day",
      "2 expert CV reviews a month, back within 24 hours",
      "A recruiter tailors your CV for 2 specific jobs a month",
      "LinkedIn profile review by a recruiter",
      "Service signals for 3 freelance services",
    ],
  },
  {
    id: "executive",
    name: "Executive",
    price: 120,
    tagline: "White-glove: unlimited reviews and a 1:1 recruiter call",
    matchesPerDay: 1000,
    autopilotPerDay: 25,
    reviewsPerMonth: 1000,
    reviewHours: 12,
    services: 5,
    benefits: [
      "Everything in Headhunter",
      "Unlimited matches, first in line on every sweep",
      "Autopilot: 25 tailored applications a day",
      "Unlimited expert CV reviews, back within 12 hours",
      "A recruiter tailors your CV for 5 specific jobs a month",
      "LinkedIn profile review and rewrite",
      "Monthly 30-minute 1:1 call with a recruiter",
      "Interview prep notes for every interview you land",
      "Service signals for 5 freelance services",
    ],
  },
];

export const TRIAL: Limits & { name: string } = {
  name: "Free trial",
  matchesPerDay: 100,
  autopilotPerDay: 5,
  reviewsPerMonth: 1,
  reviewHours: 24,
  services: 1,
};

export const tierById = (id: string | null | undefined) => TIERS.find((t) => t.id === id) ?? null;
export const PLAN_DAYS = 30;
