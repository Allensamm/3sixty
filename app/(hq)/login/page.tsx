import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser } from "@/lib/hq/auth";
import AuthForm from "../auth-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · 3sixty" };

export default async function Page() {
  if (await currentUser(getDatabase()).catch(() => null)) redirect("/jobs");
  return <AuthForm mode="login" />;
}
