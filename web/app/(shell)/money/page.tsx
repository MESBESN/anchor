import { PageHeader } from "@/components/PageHeader";
import { MoneySection } from "@/components/money/MoneySection";

export const metadata = { title: "Money — Anchor" };

// Fetched in the browser, like Work: the week and the month are read against
// the day you are standing in, which the server cannot know.
export default function MoneyPage() {
  return (
    <>
      <PageHeader
        title="Money"
        description="What you have left today, and where the rest of it went. Shared with your phone."
      />
      <MoneySection />
    </>
  );
}
