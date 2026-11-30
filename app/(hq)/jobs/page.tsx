import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser } from "@/lib/hq/auth";
import Workspace from "./workspace";

export const dynamic = "force-dynamic";
export const metadata = { title: "3sixty", robots: { index: false, follow: false } };

export default async function AppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser(getDatabase());
  const q = await searchParams;
  if (!user) {
    const next = q.view === "billing" || q.view === "payments" ? `/jobs?view=${q.view}` : "/jobs";
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 400) : undefined);
  return <Workspace initial={{ view: one(q.view), role: one(q.role), id: one(q.id), upgraded: !!q.upgraded, payment: one(q.payment), plan: one(q.plan) }} />;
}
