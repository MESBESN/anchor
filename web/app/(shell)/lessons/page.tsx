import { redirect } from "next/navigation";
import { listEntries } from "@/lib/db";
import { getCurrentUserId } from "@/lib/currentUser";
import { PageHeader } from "@/components/PageHeader";
import { EntryBrowser } from "@/components/EntryBrowser";

export const dynamic = "force-dynamic";

export default async function LessonsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  const entries = await listEntries(userId);

  return (
    <>
      <PageHeader title="Lessons" description="What each moment taught you, in your own words." />
      <EntryBrowser entries={entries} mode="lesson" />
    </>
  );
}
