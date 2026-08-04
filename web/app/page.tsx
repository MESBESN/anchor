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
        <div className="topbar-actions">
          <Link href="/profile" className="btn-icon" aria-label="Profile">
            <ProfileIcon />
          </Link>
          <Link href="/add" className="btn btn-add" aria-label="Add an entry">
            +
          </Link>
        </div>
      </div>

      <PushBanner vapidPublicKey={process.env.VAPID_PUBLIC_KEY} />

      <EntryList entries={entries} />

      <div style={{ marginTop: "auto", paddingTop: 24 }}>
        <LogoutButton />
      </div>
    </div>
  );
}

function ProfileIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    </svg>
  );
}
