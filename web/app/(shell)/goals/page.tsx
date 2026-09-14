import { PageHeader } from "@/components/PageHeader";
import { GoalsSection } from "@/components/goals/GoalsSection";

export const metadata = { title: "Goals — Anchor" };

// Fetched in the browser, like Work: whether a deadline has passed and how far
// along the straight line you should be are questions about your own today.
export default function GoalsPage() {
  return (
    <>
      <PageHeader
        title="Goals"
        description="The long road, written out ahead of time. Pick an unlocked step, do it, mark it done."
      />
      <GoalsSection />
    </>
  );
}
