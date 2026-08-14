import { redirect } from "next/navigation";
import Link from "next/link";
import { listCandidates } from "@/lib/db";
import { getCurrentUserId } from "@/lib/currentUser";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { PileBrowser } from "@/components/PileBrowser";
import { Button } from "@/components/Button";
import { BookIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/**
 * Everything you have written down but not taken on.
 *
 * A clever person learns from their own mistakes; the pile is where the rest
 * of it comes from. It is deliberately silent — no schedule, no reminders, no
 * count of how far behind you are — because the failure mode of learning from
 * other people is hoarding, and a pile that nags is one you empty carelessly
 * just to make it stop.
 */
export default async function PilePage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  const entries = await listCandidates(userId);

  return (
    <>
      <PageHeader
        title="The pile"
        description="Quotes you have kept but not taken on. Nothing here is on a schedule — it waits as long as it needs to."
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={<BookIcon size={20} />}
          title="The pile is empty"
          body="Anything you read or watch happen to someone else lands here first, and stays out of the queue until you can say when it would fire."
          action={
            <Link href="/add">
              <Button variant="primary">Write one down</Button>
            </Link>
          }
        />
      ) : (
        <PileBrowser entries={entries} />
      )}
    </>
  );
}
