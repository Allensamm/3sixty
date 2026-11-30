import { redirect } from "next/navigation";
import { getDatabase } from "@/db/postgres";
import { currentUser } from "@/lib/hq/auth";
import { isReviewer } from "@/lib/hq/reviews";
import Studio from "../../studio";
import "../../admin.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "CV Studio · 3sixty Admin", robots: { index: false, follow: false } };

export default async function StudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser(getDatabase());
  if (!user) redirect(`/login?next=/admin/studio/${encodeURIComponent(id)}`);
  if (!isReviewer(user)) redirect("/jobs");
  return <Studio id={id} />;
}
