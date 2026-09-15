import type { EntryRow } from "@/lib/db";
import { formatDate } from "./formatDate";
import { ChevronDownIcon } from "./icons";

/** One entry. quoteFirst picks which half is shown and which sits behind the disclosure. */
export function EntryCard({ entry, quoteFirst }: { entry: EntryRow; quoteFirst: boolean }) {
  const hasContext = Boolean(entry.happened || entry.felt);

  return (
    <article className="entry-card">
      {quoteFirst ? (
        <>
          <p className="entry-card-quote">&ldquo;{entry.quote}&rdquo;</p>
          {entry.author && <p className="entry-card-author">— {entry.author}</p>}
        </>
      ) : (
        <p className="entry-card-lesson">{entry.lesson}</p>
      )}

      <div className="entry-card-meta">
        <span>{formatDate(entry.created_at)}</span>
        {entry.retired && (
          <span className="tag">
            <span className="tag-dot" />
            Retired
          </span>
        )}
      </div>

      <details className="entry-card-disclosure">
        <summary>
          {quoteFirst ? "The lesson" : "The quote"}
          <ChevronDownIcon size={13} />
        </summary>
        <div className="entry-card-disclosure-body">
          {quoteFirst ? (
            <p className="text-body">{entry.lesson}</p>
          ) : (
            <>
              <p className="entry-card-disclosure-quote">&ldquo;{entry.quote}&rdquo;</p>
              {entry.author && <p className="text-meta">— {entry.author}</p>}
            </>
          )}
          {hasContext && (
            <div className="entry-card-disclosure-body">
              {entry.happened && (
                <div>
                  <div className="entry-card-disclosure-field-label">What happened</div>
                  <p className="entry-card-disclosure-field-body">{entry.happened}</p>
                </div>
              )}
              {entry.felt && (
                <div>
                  <div className="entry-card-disclosure-field-label">What I felt</div>
                  <p className="entry-card-disclosure-field-body">{entry.felt}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </details>
    </article>
  );
}
