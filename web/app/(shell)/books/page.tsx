import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { listBookSummaries } from "@/lib/bookState";
import { PageHeader } from "@/components/PageHeader";
import { BookShelf } from "@/components/books/BookShelf";

export const dynamic = "force-dynamic";
export const metadata = { title: "Books — Anchor" };

export default async function BooksPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  const books = await listBookSummaries(userId);

  return (
    <>
      <PageHeader
        title="Books"
        description="Twenty books, one at a time. Each section ends in something you do."
      />
      <BookShelf books={books} />
    </>
  );
}
