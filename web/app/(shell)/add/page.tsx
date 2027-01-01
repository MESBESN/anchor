"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { ArrowLeftIcon } from "@/components/icons";
import { useBanner } from "@/components/Banner";
import { PhotoFileButton } from "@/components/PhotoAsk";
import { uploadEntryPhoto } from "@/lib/photoResize";

type Source = "lived" | "witnessed" | "learned";

const SOURCES: { value: Source; label: string; hint: string }[] = [
  {
    value: "lived",
    label: "I lived it",
    hint: "You made the mistake. It goes straight into the queue — the consequence already did the work of making it stick.",
  },
  {
    value: "witnessed",
    label: "I watched it",
    hint: "It happened to someone else and you saw it. Borrowed, so it needs a precedent and an if-then before it joins the queue.",
  },
  {
    value: "learned",
    label: "I read or heard it",
    hint: "A book, a talk, a conversation. Borrowed, so it needs a precedent and an if-then before it joins the queue.",
  },
];

/**
 * Writing an entry and taking one on are two different acts, and this page is
 * where they separate.
 *
 * A lesson you lived arrives finished: the mistake is the episode, and there
 * is nothing left for you to supply. A lesson from someone else's life arrives
 * as a sentence you agree with, which is not the same thing at all — rehearse
 * it on a schedule and you get fluency, not change. So a borrowed lesson is
 * asked for the two things a lived one already has: a moment of your own it
 * attaches to, and an if-then that gives it something to fire on.
 */
export default function AddPage() {
  const router = useRouter();
  const [source, setSource] = useState<Source>("lived");
  const [lesson, setLesson] = useState("");
  const [quote, setQuote] = useState("");
  const [author, setAuthor] = useState("");
  const [sourceNote, setSourceNote] = useState("");
  const [happened, setHappened] = useState("");
  const [felt, setFelt] = useState("");
  const [precedent, setPrecedent] = useState("");
  const [cue, setCue] = useState("");
  const [response, setResponse] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [leftovers, setLeftovers] = useState("");
  // The lesson's photo. Skippable, but saving without one asks once first,
  // and Review keeps asking until it has one.
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [askedPhoto, setAskedPhoto] = useState(false);

  function pickPhoto(file: File) {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  const borrowed = source !== "lived";
  const canSave = Boolean(lesson.trim() && quote.trim());
  const say = useBanner();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!photo && !askedPhoto) {
      setAskedPhoto(true);
      return;
    }
    setSaving(true);
    setError(null);
    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lesson,
        quote,
        author,
        happened,
        felt,
        source,
        sourceNote,
        precedent,
        cue,
        response,
      }),
    });
    if (res.ok) {
      const body = await res.json().catch(() => null);
      let photoFailed = false;
      if (photo && body?.entry?.client_id) {
        await uploadEntryPhoto(body.entry.client_id, photo).catch(() => {
          photoFailed = true;
        });
      }
      setSaving(false);
      say(
        photoFailed
          ? "Kept, but the photo didn't attach. Review will ask for it again"
          : "Kept. It will find its way back to you",
      );
      router.push("/lessons");
      router.refresh();
    } else {
      setSaving(false);
      setError("Couldn't save. Try again.");
    }
  }

  /**
   * A photo of a labelled page, read into the fields to be corrected before
   * saving -- as the phone's scan does. Shrunk first so it uploads quickly.
   */
  async function scan(file: File) {
    setScanning(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", await shrink(file));
      const res = await fetch("/api/entries/scan", { method: "POST", body: form });
      const page = await res.json().catch(() => null);
      if (!res.ok || !page) throw new Error(page?.error ?? "Could not read that page.");
      if (page.quote) setQuote(page.quote);
      if (page.author) setAuthor(page.author);
      if (page.lesson) setLesson(page.lesson);
      if (page.happened) setHappened(page.happened);
      if (page.felt) setFelt(page.felt);
      setLeftovers(page.leftovers ?? "");
      const found = ["quote", "author", "lesson", "happened", "felt"].filter((f) => page[f]);
      say(found.length ? `Read the ${found.join(", ")}. Check it before saving` : "No labels found; the text is below");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that page.");
    } finally {
      setScanning(false);
    }
  }

  const active = SOURCES.find((s) => s.value === source)!;

  return (
    <>
      <Link href="/lessons" className="page-back">
        <ArrowLeftIcon size={14} />
        Back
      </Link>

      <PageHeader
        title="New entry"
        description="Write what you learned, and the quote that holds it. Entries can't be edited or deleted afterward, the same way the past can't."
      />

      <form onSubmit={submit} style={{ maxWidth: 520 }}>
        <div className="field">
          <label className="btn btn-secondary scan-button" aria-disabled={scanning}>
            {scanning ? "Reading the page…" : "Scan a page"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              hidden
              disabled={scanning}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) scan(file);
              }}
            />
          </label>
          <p className="field-hint">
            Label a written page QUOTE, AUTHOR, LESSON, HAPPENED, FELT and each part lands in its field.
          </p>
          {leftovers && (
            <div className="scan-leftovers">
              <div className="field-label">Read but under no label</div>
              <p className="text-description">{leftovers}</p>
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="source">Where it came from</label>
          <div className="source-choice" role="group" id="source">
            {SOURCES.map((s) => (
              <button
                key={s.value}
                type="button"
                className={`source-option${source === s.value ? " is-selected" : ""}`}
                aria-pressed={source === s.value}
                onClick={() => setSource(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="field-hint">{active.hint}</p>
        </div>

        <div className="field">
          <label htmlFor="lesson">The lesson · required</label>
          <textarea
            id="lesson"
            rows={3}
            placeholder="What do you never want to forget?"
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="quote">The quote · required</label>
          <textarea
            id="quote"
            rows={3}
            style={{ fontFamily: "var(--font-serif)" }}
            placeholder="The words that capture it"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="author">Who said it</label>
          <input id="author" placeholder="Optional" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </div>

        {borrowed && (
          <div className="field">
            <label htmlFor="sourceNote">Whose lesson it was</label>
            <input
              id="sourceNote"
              placeholder={source === "witnessed" ? "Who it happened to" : "The book, talk or person"}
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
            />
          </div>
        )}

        {!borrowed && (
          <>
            <div className="field">
              <label htmlFor="happened">What happened</label>
              <textarea
                id="happened"
                rows={2}
                placeholder="Optional"
                value={happened}
                onChange={(e) => setHappened(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="felt">What you felt</label>
              <textarea
                id="felt"
                rows={2}
                placeholder="Optional"
                value={felt}
                onChange={(e) => setFelt(e.target.value)}
              />
            </div>
          </>
        )}

        {borrowed && (
          <div className="commit-block">
            <p className="commit-block-title">To take it on</p>
            <p className="text-description">
              You didn&rsquo;t pay for this one, so it arrives without a memory attached. These three
              give it one. They are optional.
            </p>

            <div className="field">
              <label htmlFor="precedent">When it nearly happened to you</label>
              <textarea
                id="precedent"
                rows={2}
                placeholder="The closest you have come to this yourself"
                value={precedent}
                onChange={(e) => setPrecedent(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cue">When &mdash; the situation that sets it off</label>
              <input
                id="cue"
                placeholder="When someone asks me to decide on the spot…"
                value={cue}
                onChange={(e) => setCue(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="response">Then &mdash; what you do</label>
              <input
                id="response"
                placeholder="…I say I&rsquo;ll answer tomorrow."
                value={response}
                onChange={(e) => setResponse(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="field">
          <label>A photo for it</label>
          {photoPreview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="photo-pick-preview" src={photoPreview} alt="" />
          )}
          <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            <PhotoFileButton onFile={pickPhoto} label={photo ? "Choose another" : "Choose a photo"} />
          </div>
          <p className="field-hint">
            A Pinterest save or one of your own. The quote will sit on it, in its colours.
          </p>
          {askedPhoto && !photo && (
            <div className="photo-ask" role="alert">
              <div>
                <p className="photo-ask-title">No photo yet</p>
                <p className="text-description">
                  Choose one above, or keep it without — Review will ask again.
                </p>
              </div>
            </div>
          )}
        </div>

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
          <Button type="submit" variant="primary" disabled={!canSave || saving}>
            {saving ? "Keeping…" : askedPhoto && !photo ? "Keep without a photo" : "Keep this"}
          </Button>
          <Link href="/lessons">
            <Button type="button" variant="ghost">
              Cancel
            </Button>
          </Link>
        </div>
        <p className="field-hint">
          Entries cannot be edited or deleted, the same way the past cannot.
        </p>
      </form>
    </>
  );
}

/** Fits a photo inside 1600px as JPEG: a phone photo is too big to upload as is. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], "page.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
