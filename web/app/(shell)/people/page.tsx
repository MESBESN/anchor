import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { listPeople, listPersonNotes } from "@/lib/db";
import { buildPersonViews } from "@/lib/people";
import { PageHeader } from "@/components/PageHeader";
import { PeopleBrowser } from "@/components/people/PeopleBrowser";

export const dynamic = "force-dynamic";

export const metadata = { title: "People — Anchor" };

export default async function PeoplePage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [people, notes] = await Promise.all([listPeople(userId), listPersonNotes(userId)]);

  return (
    <>
      <PageHeader
        title="People"
        description="What you know about the people you want to remember properly. One a day comes back to you."
      />
      <PeopleBrowser people={buildPersonViews({ people, notes })} />
    </>
  );
}
