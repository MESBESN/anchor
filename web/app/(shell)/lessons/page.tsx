import { listEntries } from "@/lib/db";
import { PageHeader } from "@/components/PageHeader";
import { EntryBrowser } from "@/components/EntryBrowser";

export const dynamic = "force-dynamic";

export default async function LessonsPage() {
  const entries = await listEntries();

  return (
    <>
      <PageHeader title="Lessons" description="What each moment taught you, in your own words." />
      <EntryBrowser entries={entries} mode="lesson" />
    </>
  );
}
