import { PageHeader } from "@/components/PageHeader";
import { IdeasBrowser } from "@/components/ideas/IdeasBrowser";

export const metadata = { title: "Ideas — Anchor" };

// Fetched in the browser rather than here, because whether a test is open is
// a question about the moment you are asking it.
export default function IdeasPage() {
  return (
    <>
      <PageHeader
        title="Ideas"
        description="One subject at a time. Watch the playlist, then answer for it."
      />
      <IdeasBrowser />
    </>
  );
}
