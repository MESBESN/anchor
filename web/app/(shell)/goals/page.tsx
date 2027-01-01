import { PageHeader } from "@/components/PageHeader";
import { ThemesSection } from "@/components/goals/ThemesSection";

export const metadata = { title: "Goals — Anchor" };

// Fetched in the browser: whether a deadline has passed and how far along
// the straight line you should be are questions about your own today.
export default function GoalsPage() {
  return (
    <>
      <PageHeader
        title="Goals"
        description="Up to three themes at a time: each a roadmap, with the books and videos it is walked with."
      />
      <ThemesSection />
    </>
  );
}
