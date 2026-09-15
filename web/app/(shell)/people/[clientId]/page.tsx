import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUserId } from "@/lib/currentUser";
import { listPeople, listPersonNotes } from "@/lib/db";
import { buildPersonViews } from "@/lib/people";
import { PageHeader } from "@/components/PageHeader";
import { PersonMap } from "@/components/people/PersonMap";

export const dynamic = "force-dynamic";

export default async function PersonPage({ params }: { params: { clientId: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [people, notes] = await Promise.all([listPeople(userId), listPersonNotes(userId)]);
  const person = buildPersonViews({ people, notes }).find(
    (p) => p.clientId === params.clientId,
  );

  if (!person) {
    return (
      <>
        <PageHeader title="Not found" description="Nobody by that name is on this account." />
        <Link href="/people" className="page-back">
          Back to people
        </Link>
      </>
    );
  }

  return <PersonMap person={person} />;
}
