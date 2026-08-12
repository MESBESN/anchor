import { PageHeader } from "@/components/PageHeader";
import { WorkSection } from "@/components/work/WorkSection";

export const metadata = { title: "Work — Anchor" };

// The data is fetched in the browser rather than here, because every date in
// this section is a local one: which week you are in, and whether the day you
// are looking at is still open, are properties of where you are standing.
export default function WorkPage() {
  return (
    <>
      <PageHeader
        title="Work"
        description="Goals for the week, and the day you are writing. Called with #, sent on with ->."
      />
      <WorkSection />
    </>
  );
}
