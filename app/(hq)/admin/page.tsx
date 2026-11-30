import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser, isAdmin } from "@/lib/hq/auth";
import { isReviewer } from "@/lib/hq/reviews";
import AdminApp from "./admin";
import "./admin.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · 3sixty", robots: { index: false, follow: false } };

// The admin CRM. Admins (ADMIN_EMAILS) see everything; reviewers (REVIEWER_EMAILS) see the review queue only.
export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser(getDatabase());
  if (!user) redirect("/login?next=/admin");
  if (!isReviewer(user)) redirect("/jobs");
  const tab = (await searchParams).tab;
  return <AdminApp me={{ name: user.name, email: user.email, admin: isAdmin(user) }} initialTab={typeof tab === "string" ? tab : undefined} />;
}
