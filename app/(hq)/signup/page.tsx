import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser } from "@/lib/hq/auth";
import AuthForm from "../auth-form";
import { safePath } from "@/lib/hq/safe-path";

export const dynamic = "force-dynamic";
export const metadata = { title: "Start free · 3sixty", description: "Create your 3sixty account: 10 days free, no card. Upload your CV and get matched roles within minutes.", alternates: { canonical: "/signup" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = (await searchParams).next;
  const safe = safePath(next);
  if (await currentUser(getDatabase()).catch(() => null)) redirect(safe);
  return <AuthForm mode="signup" />;
}
