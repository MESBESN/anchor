import { listEntries } from "@/lib/db";
import { PageHeader } from "@/components/PageHeader";
import { EntryBrowser } from "@/components/EntryBrowser";

export const dynamic = "force-dynamic";

export default async function QuotesPage() {
  const entries = await listEntries();

  return (
    <>
      <PageHeader
        title="Quotes"
        description="The words that hold each lesson, kept in the order you wrote them."
      />
      <EntryBrowser entries={entries} mode="quote" />
    </>
  );
}
