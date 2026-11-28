export type Report = {
  id: string;
  status: "ok" | "error" | "waiting" | "partial";
  read: number;
  matched: number;
  note: string;
  time: number;
};
export type Run = {
  id: string;
  started: number;
  finished: number | null;
  status: string;
  added: number;
  inspected: number;
  reports: Report[];
};
export type Directory = {
  id: string;
  name: string;
  area: string;
  url: string;
  interval: number;
  scope: string;
  report: Report | null;
  checked: number;
  next: number;
  success: number;
};
export type Dashboard = {
  total: number;
  strong: number;
  saved: number;
  active: number;
  last: Run | null;
  directories: Directory[];
  history: Run[];
  next: number;
};

export type JobVisit = {
  fingerprint: string;
  listing_id: string;
  source: string;
  title: string;
  url: string;
  opened: number;
  job: import("./model").Job | null;
};
