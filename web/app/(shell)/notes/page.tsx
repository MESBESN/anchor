import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { ensureThoughtNotesTable, listActiveNotes } from "@/lib/notesDb";
import { PageHeader } from "@/components/PageHeader";
import { NotesWorkspace } from "@/components/notes/NotesWorkspace";

export const dynamic = "force-dynamic";

export const metadata = { title: "Notes — Anchor" };

export default async function NotesPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  await ensureThoughtNotesTable();
  const notes = await listActiveNotes(userId);

  return (
    <>
      <PageHeader
        title="Notes"
        description="Your thoughts on any field. Write freely, then ask AI for three perspectives and YouTube topics."
      />
      <NotesWorkspace initialNotes={notes} />
    </>
  );
}
