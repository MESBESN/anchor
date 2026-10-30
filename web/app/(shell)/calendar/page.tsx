import { PageHeader } from "@/components/PageHeader";
import { CalendarSection } from "@/components/calendar/CalendarSection";

export const metadata = { title: "Calendar — Anchor" };

// Fetched in the browser, like Work and Money: which week is "this week", and
// which hour is now, depend on where you are standing.
export default function CalendarPage() {
  return (
    <>
      <PageHeader
        title="Calendar"
        description="The week an hour at a time: what you planned, and what happened. Shared with your phone."
      />
      <CalendarSection />
    </>
  );
}
