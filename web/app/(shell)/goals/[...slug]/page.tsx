import { redirect } from "next/navigation";

// /goals is the roadmap page and has nothing beneath it. The ladders that used
// to live at /goals/<slug> are at /ladders/<slug> now, so an old link or
// bookmark such as /goals/mathematics goes on to the ladder it meant.
export default function GoalsSubpath({ params }: { params: { slug: string[] } }) {
  const slug = params.slug?.[0];
  redirect(slug ? `/ladders/${encodeURIComponent(slug)}` : "/goals");
}
