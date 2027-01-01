"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ArrowLeftIcon, TargetIcon } from "@/components/icons";
import { IdeaTest } from "@/components/ideas/IdeaTest";
import { RoadmapPanel } from "@/components/goals/GoalsSection";
import { RetireAnimation } from "@/components/goals/RetireAnimation";
import { SegmentedControl } from "@/components/SegmentedControl";
import { formatWait } from "@/lib/ideas";
import { formatDate } from "@/components/goals/roadmapParts";
import {
  MAX_ACTIVE_THEMES,
  FULL_MESSAGE,
  type BookView,
  type TestSummary,
  type ThemeItemView,
  type ThemeView,
} from "@/lib/themes";
import { localDateString } from "@/lib/work";

// The Goals tab: at most three active themes at the top, each a roadmap with
// its books, videos and tests; a quiet shelf of retired ones below.

function useThemes() {
  const [today] = useState(() => localDateString());
  const [themes, setThemes] = useState<ThemeView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await fetch(`/api/themes?today=${today}`, { cache: "no-store" });
    if (!res.ok) {
      setError("Could not load your goals.");
      return;
    }
    setThemes((await res.json()).themes);
  }, [today]);
  useEffect(() => {
    void load();
  }, [load]);
  return { today, themes, error, load };
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

function Ring({ share, color }: { share: number; color: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg className="theme-ring" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r={r} className="theme-ring-track" />
      <circle
        cx="28"
        cy="28"
        r={r}
        className="theme-ring-fill"
        style={{ stroke: color, strokeDasharray: c, strokeDashoffset: c * (1 - share) }}
      />
      <text x="28" y="32" textAnchor="middle" className="theme-ring-text">
        {pct(share)}
      </text>
    </svg>
  );
}

function ThemeCard({ theme }: { theme: ThemeView }) {
  return (
    <Link
      href={`/goals/${encodeURIComponent(theme.clientId)}`}
      className="theme-card"
      style={{ ["--theme" as string]: theme.color }}
    >
      <Ring share={theme.progress} color={theme.color} />
      <span className="theme-card-text">
        <span className="theme-card-title">{theme.title}</span>
        {theme.blockTitle && <span className="theme-card-block">{theme.blockTitle}</span>}
        <span className="text-meta">{theme.summary}</span>
      </span>
    </Link>
  );
}

export function ThemesSection() {
  const { themes, error } = useThemes();
  if (error) return <p className="book-error">{error}</p>;
  if (themes === null) return <p className="text-meta">Loading…</p>;
  if (themes.length === 0) {
    return (
      <EmptyState
        icon={<TargetIcon size={22} />}
        title="No themes yet"
        body="A theme is a roadmap with its books and videos, written ahead of time. Load one with npm run seed-roadmap -- --user <email> --file <plan>.json."
      />
    );
  }
  const active = themes.filter((t) => t.status === "active" && !t.waiting);
  const waiting = themes.filter((t) => t.waiting);
  const retired = themes.filter((t) => t.status === "retired");
  return (
    <div className="themes">
      <section className="themes-block">
        <p className="text-label">
          Active · {active.length} of {MAX_ACTIVE_THEMES}
        </p>
        {active.length === 0 ? (
          <p className="text-meta">Nothing active. Bring a theme back from the shelf below.</p>
        ) : (
          <div className="theme-cards">
            {active.map((t) => (
              <ThemeCard key={t.clientId} theme={t} />
            ))}
          </div>
        )}
      </section>
      {waiting.length > 0 && (
        <section className="themes-block">
          <p className="text-label">Waiting for a place</p>
          <p className="text-meta">Only three run at once. Retire one to make room.</p>
          <div className="theme-cards">
            {waiting.map((t) => (
              <ThemeCard key={t.clientId} theme={t} />
            ))}
          </div>
        </section>
      )}
      {retired.length > 0 && (
        <section className="themes-block theme-shelf">
          <p className="text-label">Retired shelf</p>
          <ul className="theme-shelf-list">
            {retired.map((t) => (
              <li key={t.clientId}>
                <Link href={`/goals/${encodeURIComponent(t.clientId)}`} className="theme-shelf-row">
                  <span className="theme-shelf-spine" style={{ background: t.color }} aria-hidden="true" />
                  <span className="theme-shelf-title">{t.title}</span>
                  <span className="text-meta">
                    {pct(t.progress)}
                    {t.retiredAt ? ` · retired ${formatDate(t.retiredAt.slice(0, 10))}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---- one theme -----------------------------------------------------------------

type Running = { kind: TestSummary["kind"]; target: string; title: string };

function TestChip({
  test,
  title,
  run,
  readOnly,
}: {
  test: TestSummary | null;
  title: string;
  run: (r: Running) => void;
  readOnly: boolean;
}) {
  if (!test) return null;
  const last = test.lastScore !== null ? `last ${test.lastScore}/${test.lastOutOf}` : `${test.questionCount} questions`;
  if (readOnly || test.state === "waiting") {
    return (
      <span className="theme-test-chip is-waiting">
        Test · {last}
        {!readOnly && test.nextAvailableAt ? ` · again ${formatWait(test.nextAvailableAt - Date.now())}` : ""}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="theme-test-chip"
      onClick={() => run({ kind: test.kind, target: test.target, title })}
    >
      Take the test · {last}
    </button>
  );
}

function DoneBox({
  item,
  toggle,
  readOnly,
}: {
  item: ThemeItemView;
  toggle: (item: ThemeItemView) => void;
  readOnly: boolean;
}) {
  return (
    <button
      type="button"
      className={`theme-check${item.done ? " is-done" : ""}`}
      aria-pressed={item.done}
      aria-label={item.done ? `Mark ${item.title} not done` : `Mark ${item.title} done`}
      disabled={readOnly}
      onClick={() => toggle(item)}
    >
      <span aria-hidden="true">{item.done ? "✓" : ""}</span>
    </button>
  );
}

function BookBlock({
  book,
  toggle,
  run,
  readOnly,
}: {
  book: BookView;
  toggle: (item: ThemeItemView) => void;
  run: (r: Running) => void;
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="theme-book">
      <div className="theme-row">
        {book.chapters.length === 0 && <DoneBox item={book} toggle={toggle} readOnly={readOnly} />}
        <button type="button" className="theme-row-main" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="theme-row-title">{book.title}</span>
          <span className="text-meta">
            {[book.author, book.chapters.length > 0 && `${book.chaptersDone} of ${book.chapters.length} chapters`]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </button>
        <TestChip test={book.test} title={book.title} run={run} readOnly={readOnly} />
      </div>
      {book.chapters.length > 0 && (
        <div className="theme-bar" aria-hidden="true">
          <span style={{ width: pct(book.chaptersDone / book.chapters.length) }} />
        </div>
      )}
      {open && book.chapters.length > 0 && (
        <ul className="theme-rows theme-chapters">
          {book.chapters.map((c) => (
            <li key={c.clientId} className="theme-row">
              <DoneBox item={c} toggle={toggle} readOnly={readOnly} />
              <span className="theme-row-main">
                <span className="theme-row-title">{c.title}</span>
                <span className="text-meta">
                  {[c.week && `week ${c.week}`, c.doneOn && `done ${formatDate(c.doneOn)}`].filter(Boolean).join(" · ")}
                </span>
              </span>
              <TestChip test={c.test} title={`${book.title}: ${c.title}`} run={run} readOnly={readOnly} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const TABS = [
  { value: "roadmap", label: "Roadmap" },
  { value: "books", label: "Books" },
  { value: "videos", label: "Videos" },
  { value: "tests", label: "Tests" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export function ThemeDetail({ clientId }: { clientId: string }) {
  const { today, themes, error, load } = useThemes();
  const [tab, setTab] = useState<Tab>("roadmap");
  const [running, setRunning] = useState<Running | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [retiring, setRetiring] = useState(false);
  const [confirm, setConfirm] = useState(false);

  if (error) return <p className="book-error">{error}</p>;
  if (themes === null) return <p className="text-meta">Loading…</p>;
  const theme = themes.find((t) => t.clientId === clientId);
  if (!theme) {
    return (
      <EmptyState
        icon={<TargetIcon size={22} />}
        title="No such theme"
        body="It may have a different name now."
        action={
          <Link href="/goals" className="page-back">
            Back to Goals
          </Link>
        }
      />
    );
  }
  const readOnly = theme.status === "retired";
  const activeNow = themes.filter((t) => t.status === "active" && !t.waiting).length;

  const toggle = async (item: ThemeItemView) => {
    setBusy(true);
    await fetch(`/api/themes/items/${encodeURIComponent(item.clientId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: !item.done, localDate: today }),
    });
    await load();
    setBusy(false);
  };

  const setStatus = async (action: "retire" | "activate") => {
    setProblem(null);
    const res = await fetch(`/api/themes/${encodeURIComponent(theme.clientId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      setProblem((await res.json().catch(() => null))?.error ?? "That did not save.");
      return false;
    }
    return true;
  };

  const retire = async () => {
    setConfirm(false);
    setRetiring(true);
    if (!(await setStatus("retire"))) setRetiring(false);
  };

  if (running) {
    const back = async () => {
      setRunning(null);
      await load();
    };
    return (
      <div className="book-workout">
        <button type="button" className="page-back" onClick={back}>
          <ArrowLeftIcon />
          {theme.title}
        </button>
        <p className="text-label">{running.title}</p>
        <IdeaTest
          clientId={`${running.kind}:${running.target}`}
          base={`/api/themes/tests/${running.kind}/${encodeURIComponent(running.target)}`}
          onDone={back}
          onCancel={back}
        />
      </div>
    );
  }

  const allTests: { title: string; test: TestSummary }[] = [
    ...theme.roadmap.nodes.flatMap((n) => (theme.stepTests[n.clientId] ? [{ title: n.title, test: theme.stepTests[n.clientId] }] : [])),
    ...theme.books.flatMap((b) => [
      ...(b.test ? [{ title: b.title, test: b.test }] : []),
      ...b.chapters.flatMap((c) => (c.test ? [{ title: `${b.title}: ${c.title}`, test: c.test }] : [])),
    ]),
    ...theme.videos.flatMap((v) => (v.test ? [{ title: v.title, test: v.test }] : [])),
  ];
  const tabs = TABS.filter(
    (t) =>
      t.value === "roadmap" ||
      (t.value === "books" && theme.books.length > 0) ||
      (t.value === "videos" && theme.videos.length > 0) ||
      (t.value === "tests" && allTests.length > 0),
  );

  return (
    <div className={`theme-detail${readOnly ? " is-retired" : ""}`} style={{ ["--theme" as string]: theme.color }}>
      {retiring && (
        <RetireAnimation
          title={theme.title}
          color={theme.color}
          onDone={async () => {
            await load();
            setRetiring(false);
          }}
        />
      )}
      <Link href="/goals" className="page-back">
        <ArrowLeftIcon />
        Goals
      </Link>
      <header className="theme-head">
        <Ring share={theme.progress} color={theme.color} />
        <div className="theme-head-text">
          <h2 className="theme-head-title">{theme.title}</h2>
          <p className="text-meta">
            {readOnly
              ? `Retired${theme.retiredAt ? ` ${formatDate(theme.retiredAt.slice(0, 10))}` : ""} · everything done here stays`
              : theme.blockTitle ?? theme.summary}
          </p>
        </div>
      </header>

      {tabs.length > 1 && (
        <SegmentedControl label="Show" options={[...tabs]} value={tab} onChange={(v) => setTab(v as Tab)} />
      )}

      {tab === "roadmap" && (
        <RoadmapPanel view={theme.roadmap} today={today} reload={load} readOnly={readOnly} />
      )}

      {tab === "books" && (
        <ul className="theme-rows">
          {theme.books.map((b) => (
            <BookBlock key={b.clientId} book={b} toggle={busy ? () => {} : toggle} run={setRunning} readOnly={readOnly} />
          ))}
        </ul>
      )}

      {tab === "videos" && (
        <ul className="theme-rows">
          {theme.videos.map((v) => (
            <li key={v.clientId} className="theme-row">
              <DoneBox item={v} toggle={busy ? () => {} : toggle} readOnly={readOnly} />
              <span className="theme-row-main">
                <a className="theme-row-title" href={v.url ?? undefined} target="_blank" rel="noreferrer">
                  {v.title}
                </a>
                <span className="text-meta">
                  {[
                    v.week && `week ${v.week}${v.weekStarts ? ` (from ${formatDate(v.weekStarts)})` : ""}`,
                    v.minutes && `${Math.round(v.minutes)} min`,
                    v.doneOn && `watched ${formatDate(v.doneOn)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <TestChip test={v.test} title={v.title} run={setRunning} readOnly={readOnly} />
            </li>
          ))}
        </ul>
      )}

      {tab === "tests" && (
        <ul className="theme-rows">
          {allTests.map(({ title, test }) => (
            <li key={`${test.kind}:${test.target}`} className="theme-row">
              <span className="theme-row-main">
                <span className="theme-row-title">{title}</span>
                <span className="text-meta">
                  {test.kind} · {test.testsTaken === 0 ? "not taken yet" : `taken ${test.testsTaken}× · step ${test.rung}`} · pass{" "}
                  {test.passScore} of {Math.min(10, test.questionCount)}
                </span>
              </span>
              <TestChip test={test} title={title} run={setRunning} readOnly={readOnly} />
            </li>
          ))}
        </ul>
      )}

      <section className="theme-foot">
        {problem && (
          <p className="book-error" role="alert">
            {problem}
          </p>
        )}
        {readOnly ? (
          <>
            <p className="text-meta">
              {activeNow >= MAX_ACTIVE_THEMES ? FULL_MESSAGE : "Bring it back and it picks up where it stopped."}
            </p>
            <Button
              variant="secondary"
              disabled={activeNow >= MAX_ACTIVE_THEMES}
              onClick={async () => {
                if (await setStatus("activate")) await load();
              }}
            >
              Bring back
            </Button>
          </>
        ) : theme.waiting ? (
          <p className="text-meta">{FULL_MESSAGE}</p>
        ) : confirm ? (
          <div className="theme-confirm">
            <p className="text-meta">Retire {theme.title}? It moves to the shelf, and everything in it stays readable.</p>
            <div className="theme-confirm-row">
              <Button variant="primary" onClick={retire}>
                Retire it
              </Button>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Keep going
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            Retire this theme
          </Button>
        )}
      </section>
    </div>
  );
}
