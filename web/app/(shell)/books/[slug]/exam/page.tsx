import { notFound, redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { getBook } from "@/lib/db";
import { BookExamView } from "@/components/books/BookExamView";

export const dynamic = "force-dynamic";

export default async function BookExamPage({ params }: { params: { slug: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const book = await getBook(userId, params.slug);
  if (!book) notFound();

  return <BookExamView slug={book.client_id} title={book.title} />;
}
