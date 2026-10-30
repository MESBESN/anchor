"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { IdeaTest } from "@/components/ideas/IdeaTest";
import { ArrowLeftIcon } from "@/components/icons";

/** A book's exam, run by the same test screen as an idea's. */
export function BookExamView({ slug, title }: { slug: string; title: string }) {
  const router = useRouter();
  const back = () => {
    router.push(`/books/${slug}`);
    router.refresh();
  };
  return (
    <div className="book-workout">
      <Link href={`/books/${slug}`} className="page-back">
        <ArrowLeftIcon />
        {title}
      </Link>
      <IdeaTest clientId={slug} base={`/api/books/${slug}/exam`} onDone={back} onCancel={back} />
    </div>
  );
}
