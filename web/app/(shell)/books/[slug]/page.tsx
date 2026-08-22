import { notFound, redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { getBookDetail } from "@/lib/bookState";
import { BookDetailView } from "@/components/books/BookDetailView";

export const dynamic = "force-dynamic";

export default async function BookPage({ params }: { params: { slug: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const detail = await getBookDetail(userId, params.slug);
  if (!detail) notFound();

  return <BookDetailView detail={detail} />;
}
