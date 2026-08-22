import { notFound, redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { getSectionWorkout } from "@/lib/bookState";
import { SectionWorkoutView } from "@/components/books/SectionWorkoutView";

export const dynamic = "force-dynamic";

export default async function SectionPage({
  params,
}: {
  params: { slug: string; ordinal: string };
}) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const ordinal = Number(params.ordinal);
  if (!Number.isInteger(ordinal) || ordinal < 1) notFound();

  const workout = await getSectionWorkout(userId, params.slug, ordinal);
  if (!workout) notFound();

  return <SectionWorkoutView initial={workout} />;
}
