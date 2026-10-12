// A public, data-free page that renders the design system with dummy content.
// It exists so the palette, type, and component states can be reviewed (and
// later matched on the phone) without signing in and without touching a real
// journal entry.

import { ThemeSetting } from "@/components/ThemeSetting";

export const metadata = { title: "Anchor — Styleguide", robots: { index: false } };

// Hexes are omitted deliberately: the swatch shows the live token, which is
// the thing that has to stay correct.
const swatches = [
  ["Canvas", "var(--color-canvas)"],
  ["Surface", "var(--color-surface)"],
  ["Elevated", "var(--color-surface-elevated)"],
  ["Ink", "var(--color-ink)"],
  ["Accent", "var(--color-accent)"],
  ["Accent ink", "var(--color-accent-ink)"],
  ["Cream", "var(--color-cream)"],
  ["Highlight", "var(--color-highlight)"],
];

export default function StyleguidePage() {
  return (
    <main
      style={{
        maxWidth: "var(--content-max-width)",
        margin: "0 auto",
        padding: "var(--space-12) var(--space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-12)",
      }}
    >
      <header style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <p className="text-section-heading">Design system</p>
        <h1 className="text-page-title">Anchor, in its new colours</h1>
        <p className="text-description">
          Azure to point, yellow to highlight — on paper in light, on dark brown at
          night. Switch below and everything on this page follows.
        </p>
        <div className="settings-section-body" style={{ marginTop: "var(--space-2)" }}>
          <ThemeSetting />
        </div>
      </header>

      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <h2 className="text-section-heading">Palette</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "var(--space-3)",
          }}
        >
          {swatches.map(([name, token]) => (
            <div
              key={name}
              style={{
                border: "1px solid var(--color-border-default)",
                borderRadius: "var(--radius-md)",
                overflow: "hidden",
              }}
            >
              <div style={{ background: token, height: 56 }} />
              <div style={{ padding: "var(--space-3)" }}>
                <div className="text-label">{name}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <h2 className="text-section-heading">Type</h2>
        <p className="text-reading">
          &ldquo;You have power over your mind —{" "}
          <span className="highlight">not outside events</span>. Realize this, and you
          will find strength.&rdquo;
        </p>
        <p className="text-body">
          The serif is the user&rsquo;s voice: quotes, reflections, page titles. This
          sentence is the app talking, so it is set in the sans.
        </p>
        <p className="text-description">Description — secondary information.</p>
        <p className="text-meta">Meta — 12px, muted, never the only signal.</p>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <h2 className="text-section-heading">Buttons</h2>
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <button className="btn btn-primary">New entry</button>
          <button className="btn btn-secondary">Secondary</button>
          <button className="btn btn-accent-outline">Accent outline</button>
          <button className="btn btn-ghost">Ghost</button>
          <button className="btn btn-danger-ghost">Delete</button>
          <button className="btn btn-primary" disabled>
            Disabled
          </button>
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <h2 className="text-section-heading">Cards &amp; data</h2>
        <article className="entry-card">
          <p className="entry-card-quote">
            &ldquo;The impediment to action advances action. What stands in the way becomes
            the way.&rdquo;
          </p>
          <p className="entry-card-author">Marcus Aurelius</p>
          <p className="entry-card-lesson">
            Stop treating the obstacle as the reason you cannot start.
          </p>
          <div className="entry-card-meta">
            <span className="tag">
              <span className="tag-dot" />
              Reviewed
            </span>
            <span className="text-meta">3 days ago</span>
          </div>
        </article>

        <div className="stat-row">
          <div className="stat-tile">
            <div className="stat-value">12</div>
            <div className="stat-label">Entries</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">4</div>
            <div className="stat-label">Habits</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">86%</div>
            <div className="stat-label">Kept</div>
          </div>
        </div>

        <div className="score-row">
          <span className="score-lesson">Sleep before midnight</span>
          <span className="score-bar-track">
            <span className="score-bar-fill" style={{ width: "72%" }} />
          </span>
          <span className="score-value">72%</span>
        </div>
      </section>

      <section className="money" style={{ gap: "var(--space-4)" }}>
        <h2 className="text-section-heading">Money parts</h2>
        <div className="money-card">
          <span className="field-label">Left today</span>
          <p className="money-hero">380,00 ₺</p>
          <div className="money-bar">
            <div className="money-bar-fill" style={{ width: "34%" }} />
          </div>
          <div className="money-chips">
            <button type="button" className="money-chip" aria-pressed="true">Spend</button>
            <button type="button" className="money-chip" aria-pressed="false">Income</button>
            <button type="button" className="money-chip" aria-pressed="false">Transfer</button>
          </div>
        </div>
        <ul className="money-list">
          <li className="money-row">
            <div className="money-row-main">
              <span className="money-row-title">Food</span>
              <span className="text-meta">2026-10-12 · Cash</span>
            </div>
            <span className="money-amount">−120,00 ₺</span>
            <div className="money-row-actions">
              <button type="button" className="money-link">Edit</button>
              <button type="button" className="money-link">Remove</button>
            </div>
          </li>
        </ul>
        {/* The banner, held in place here; in the app it rises from the bottom. */}
        <div className="banner" style={{ position: "static", transform: "none", animation: "none", width: "100%" }}>
          <span className="banner-text">Deleted Food · 120,00 ₺</span>
          <button type="button" className="banner-action">Undo</button>
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <h2 className="text-section-heading">Form</h2>
        <div className="field">
          <label htmlFor="sg-input">Lesson</label>
          <input id="sg-input" placeholder="What did today teach you?" />
          <p className="field-hint">Focus the field to see the azure ring.</p>
        </div>
        <div className="field">
          <label htmlFor="sg-error">With an error</label>
          <input id="sg-error" defaultValue="not-an-email" />
          <p className="field-error">That address is missing an @ — check it and retry.</p>
        </div>
      </section>
    </main>
  );
}
