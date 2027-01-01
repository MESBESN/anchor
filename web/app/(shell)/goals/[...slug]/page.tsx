import { ThemeDetail } from "@/components/goals/ThemesSection";

export const metadata = { title: "Goals — Anchor" };

// One theme: /goals/<roadmap id>. Its roadmap (list or map), books, videos
// and tests. An old ladder link lands here too and offers the way back.
export default function ThemePage({ params }: { params: { slug: string[] } }) {
  return <ThemeDetail clientId={decodeURIComponent(params.slug[0])} />;
}
