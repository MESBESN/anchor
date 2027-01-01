import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { getPendingReview, hasFired, listEntries } from "@/lib/db";
import { deriveQueue } from "@/lib/queue";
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

  // The phone's announcement wins when there is one: it may be holding ratings
  // that have not reached the server yet. With no announcement the queue is
  // derived from the log instead, so the website works on its own rather than
  // waiting for a particular device to wake up.
  const announced = pending?.entry_client_id
    ? entries.find((e) => e.client_id === pending.entry_client_id)
    : undefined;
  const derived = announced ? null : await deriveQueue(userId);
  const entry = announced ?? derived?.entry ?? undefined;
  const waitingForHour = !entry && derived?.waiting === true;
  // Asked the same way whichever surface picked the entry, so the prompt does
  // not change wording depending on whether the phone was awake.
  const everFired = entry ? await hasFired(userId, entry.client_id) : false;

  return (
    <>
      <PageHeader
        title="Review"
        description="One lesson at a time. Read the quote, and see if the lesson comes back before you look."
      />

      {!entry ? (
        <EmptyState
          icon={<RepeatIcon size={20} />}
          title="Nothing is waiting"
          body={
            waitingForHour
              ? "You have just rated one. The next unlocks an hour after the last, so nothing ever stacks up while you are away."
              : entries.length === 0
                ? "Write an entry first — a lesson, and the quote that holds it. It joins the queue straight away."
                : "Everything due has been reviewed. The next one comes back when its turn arrives."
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
          source={entry.source}
          precedent={entry.precedent}
          cue={entry.cue}
          response={entry.response}
          everFired={everFired}
          photoPath={entry.photo_path ?? null}
          photoPalette={entry.photo_palette ?? null}
        />
      )}
    </>
  );
}
