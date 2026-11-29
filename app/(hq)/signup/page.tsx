import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser } from "@/lib/hq/auth";
import AuthForm from "../auth-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Start free · 3sixty" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = (await searchParams).next;
  const safe = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/jobs";
  if (await currentUser(getDatabase()).catch(() => null)) redirect(safe);
  return <AuthForm mode="signup" />;
}
