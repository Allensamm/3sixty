import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser } from "@/lib/hq/auth";
import GigDesk from "./gigs";
import "./gigs.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gig Desk · 3sixty", description: "Freelance work posted in the last 12 hours. Free for every 3sixty member.", robots: { index: false, follow: false } };

// Free for every signed-in member, whatever their plan or trial status.
export default async function GigsPage() {
  const user = await currentUser(getDatabase());
  if (!user) redirect("/signup?next=/gigs");
  return <GigDesk />;
}
