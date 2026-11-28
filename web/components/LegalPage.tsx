import type { ReactNode } from "react";
import Link from "next/link";

/** The plain reading page the privacy policy and the deletion instructions share. Public: no sign-in. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="legal-page">
      <article className="legal-card">
        <Link href="/login" className="legal-brand">
          Anchor
        </Link>
        <h1 className="text-page-title">{title}</h1>
        <p className="text-description">Last updated {updated}</p>
        {children}
      </article>
    </main>
  );
}

/** Where to write. Set ANCHOR_CONTACT_EMAIL on the server; it is the same address as the Play Store listing. */
export function contactEmail(): string | null {
  return process.env.ANCHOR_CONTACT_EMAIL?.trim() || null;
}
