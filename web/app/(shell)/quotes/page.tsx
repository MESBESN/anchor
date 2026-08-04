import { redirect } from "next/navigation";
import { listEntries } from "@/lib/db";
import { getCurrentUserId } from "@/lib/currentUser";
import { PageHeader } from "@/components/PageHeader";
import { EntryBrowser } from "@/components/EntryBrowser";

export const dynamic = "force-dynamic";

export default async function QuotesPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  const entries = await listEntries(userId);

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
