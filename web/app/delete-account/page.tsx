import Link from "next/link";
import { LegalPage, contactEmail } from "@/components/LegalPage";

export const metadata = { title: "Delete your account — Anchor" };

export default function DeleteAccountPage() {
  const email = contactEmail();
  return (
    <LegalPage title="Delete your Anchor account" updated="27 November 2026">
      <p>
        Deleting your account removes it and everything in it from Anchor&apos;s server, straight away and for good:
        your email address, lessons, habits, money, people and their photos, goals, reading progress, calendar, notes, work,
        wardrobe and profile picture. Nothing is kept.
      </p>

      <h2>From the Android app</h2>
      <ol>
        <li>Open Anchor and tap your profile picture.</li>
        <li>Open Settings and tap Delete account.</li>
        <li>Type your email to confirm.</li>
      </ol>
      <p>The app also clears its own copy of your data on the phone.</p>

      <h2>From the website</h2>
      <ol>
        <li>
          <Link href="/login?next=/settings">Sign in</Link> with your email and the code sent to it.
        </li>
        <li>Go to Settings, then Delete account, and type your email to confirm.</li>
      </ol>

      <h2>Without signing in</h2>
      <p>
        {email ? (
          <>
            Email <a href={`mailto:${email}?subject=Delete%20my%20Anchor%20account`}>{email}</a> from the address you
            signed up with
          </>
        ) : (
          <>Write to the contact email on Anchor&apos;s Google Play listing from the address you signed up with</>
        )}
        , asking to delete your account. It is deleted within 30 days and you get a reply when it is done.
      </p>
    </LegalPage>
  );
}
