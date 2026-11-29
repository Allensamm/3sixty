import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser, isAdmin } from "@/lib/hq/auth";
import ScoutDesk from "../scout-desk";

export const dynamic = "force-dynamic";
export const metadata = { title: "3sixty · Gigs" };

// The original single-user scouting desk, now behind an admin sign-in.
export default async function Gigs() {
  const user = await currentUser(getDatabase());
  if (!user) redirect("/login?next=/gigs");
  if (!isAdmin(user)) redirect("/jobs");
  return <ScoutDesk />;
}
