import Link from "next/link";
import { listEntries } from "@/lib/db";
import EntryList from "./EntryList";
import PushBanner from "./PushBanner";
import LogoutButton from "./LogoutButton";

export const dynamic = "force-dynamic";

export default async function BrowsePage() {
  const entries = await listEntries();

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand serif">Anchor</div>
        <Link href="/add" className="btn btn-add">
          +
        </Link>
      </div>

      <PushBanner vapidPublicKey={process.env.VAPID_PUBLIC_KEY} />

      <EntryList entries={entries} />

      <div style={{ marginTop: "auto", paddingTop: 24 }}>
        <LogoutButton />
      </div>
    </div>
  );
}
