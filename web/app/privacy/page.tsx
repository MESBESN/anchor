import Link from "next/link";
import { LegalPage, contactEmail } from "@/components/LegalPage";

export const metadata = { title: "Privacy policy — Anchor" };

export default function PrivacyPage() {
  const email = contactEmail();
  return (
    <LegalPage title="Privacy policy" updated="30 December 2026">
      <p>
        Anchor is a personal journal: lessons and the quotes that carry them, habits, money, the people in your life,
        goals, books and a calendar. It is made by one independent developer. This page says what it keeps, where, and
        how to delete it.
      </p>

      <h2>What Anchor stores</h2>
      <ul>
        <li>
          <strong>Your email address</strong>, to sign you in with a one-time code. There are no passwords.
        </li>
        <li>
          <strong>What you write in it</strong>: lessons, quotes and reviews; habits and their check-ins; money entries,
          accounts, subscriptions and budgets; people, notes about them and their photos; goals; reading progress and
          answers; calendar plans; work projects and daily pages; notes and the AI perspectives on them; and your profile
          picture.
        </li>
        <li>
          <strong>Your Wardrobe</strong>, if you use it on the website: body measurements, a video of you, the 3D model
          made from it, and photos of your clothes. These files are kept in private storage that only your account can
          open. The video is deleted once the 3D model is ready; until then it stays, unless you delete it.
        </li>
        <li>
          <strong>Push subscriptions</strong>, if you turn on notifications in the browser, so reminders can reach you.
        </li>
      </ul>
      <p>
        Anchor does not collect your location, contacts, advertising ID or usage analytics, shows no ads, and never sells
        or shares your data for advertising.
      </p>

      <h2>On your phone</h2>
      <p>
        The Android app keeps its own copy of your data in the app&apos;s private storage, so it works offline. Photos you
        take or pick for scanning text are read on the phone (text recognition runs on the device) and are not uploaded.
        Photos you add to goals in the Money tab&apos;s Jar are uploaded with the goal when you are signed in, so the
        website can show them. The camera is used only when you tap to take a photo.
      </p>

      <h2>On the server</h2>
      <p>
        When you sign in, the app syncs your data with Anchor&apos;s server so the website and the phone show the same
        thing. It relies on these providers, who process
        data only to provide their service, except where the AI providers entry says otherwise:
      </p>
      <ul>
        <li>Vercel: hosting, and storage for uploaded pictures and Wardrobe files.</li>
        <li>Neon: the database.</li>
        <li>
          Anthropic: once a night, the server opens the shop link of each Jar goal to check its price. When a page does
          not state its price in a machine-readable way, the page&apos;s text and the goal&apos;s name are sent to
          Anthropic&apos;s Claude API to read the price. Nothing else about you is sent.
        </li>
        <li>
          AI providers, only when you tap Analyze on a note: that note&apos;s field, title and text are sent to one of
          Google (Gemini), Groq, OpenRouter or Vercel&apos;s AI Gateway to write the perspectives. If one does not answer,
          the next is tried, so more than one may receive the note. OpenRouter and Vercel pass it on to the company
          running the model. Your name and email are not sent. Anchor uses free plans, and on those a provider may keep
          the text and use it to improve its models, so do not analyze a note you want to keep private. Notes you never
          analyze are not sent.
        </li>
        <li>Resend: sending the sign-in code to your email.</li>
      </ul>
      <p>
        The Wardrobe&apos;s 3D model is built by a worker you start yourself, in your own Google Colab or Kaggle account.
        It downloads your video there to do the work, under that service&apos;s own terms.
      </p>
      <p>Data travels over encrypted connections (HTTPS).</p>

      <h2>How long it is kept</h2>
      <p>
        Until you delete it. Deleting an item takes it out of the app and the website, but for many items the server
        keeps a hidden copy, so that your other devices learn it was deleted. Deleting your account removes your account and everything in it
        from the server at once, including those hidden copies and
        your uploaded files. Copies on your own phone are removed when you delete the
        account from the app or uninstall it.
      </p>

      <h2>Deleting your account</h2>
      <p>
        In the app: Settings, Delete account. On the website: Settings, Delete account. Without either, see{" "}
        <Link href="/delete-account">how to delete your account</Link>.
      </p>

      <h2>Children</h2>
      <p>Anchor is not directed at children under 13 and does not knowingly collect their data.</p>

      <h2>Changes and contact</h2>
      <p>
        If this policy changes, the date at the top changes with it.{" "}
        {email ? (
          <>
            Questions or requests: <a href={`mailto:${email}`}>{email}</a>.
          </>
        ) : (
          <>Questions or requests: write to the contact email on Anchor&apos;s Google Play listing.</>
        )}
      </p>
    </LegalPage>
  );
}
