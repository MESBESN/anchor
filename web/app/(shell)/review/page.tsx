import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { getPendingReview, listEntries } from "@/lib/db";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { RepeatIcon } from "@/components/icons";
import { ReviewFlow } from "@/components/ReviewFlow";

export const dynamic = "force-dynamic";

/**
 * The review, on a laptop.
 *
 * What is pending is decided entirely by the phone and announced to the
 * server; nothing here works it out. That is deliberate — two implementations
 * of the schedule would be two things to drift apart, and the phone is the one
 * holding the queue.
 */
export default async function ReviewPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [pending, entries] = await Promise.all([getPendingReview(userId), listEntries(userId)]);
  const entry = pending?.entry_client_id
    ? entries.find((e) => e.client_id === pending.entry_client_id)
    : undefined;

  return (
    <>
      <PageHeader
        title="Review"
        description="One lesson at a time. Sit with the date before you open it."
      />

      {!entry ? (
        <EmptyState
          icon={<RepeatIcon size={20} />}
          title="Nothing is waiting"
          body={
            pending?.entry_client_id
              ? "The lesson that was waiting isn't on this account any more."
              : "The next lesson unlocks an hour after the last one was rated. Your phone decides when — this page follows."
          }
        />
      ) : (
        <ReviewFlow
          entryClientId={entry.client_id}
          writtenOn={pending?.written_on ?? null}
          createdAt={entry.created_at}
          quote={entry.quote}
          author={entry.author}
          lesson={entry.lesson}
          happened={entry.happened}
          felt={entry.felt}
        />
      )}
    </>
  );
}
