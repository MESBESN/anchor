import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  getBook,
  getBookSession,
  listBookSections,
  markSectionRead,
  openBookSession,
  updateBookSession,
} from "@/lib/db";
import { isValidLocalDate } from "@/lib/habits";
import { getSectionWorkout } from "@/lib/bookState";
import { notOpenProblem } from "@/lib/books";

export const dynamic = "force-dynamic";

const ordinalOf = (raw: string) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** The workout as it currently stands, with keys withheld until answered. */
export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string; ordinal: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ordinal = ordinalOf(params.ordinal);
  if (ordinal === null) return NextResponse.json({ error: "Bad section" }, { status: 400 });

  const workout = await getSectionWorkout(userId, params.slug, ordinal);
  if (!workout) return NextResponse.json({ error: "No such section" }, { status: 404 });
  return NextResponse.json({ workout });
}

/**
 * Opens the session for a section and saves whatever has been written.
 *
 * Idempotent on the way in: one session per section, so coming back on a third
 * evening continues the same record rather than starting a new one. Every
 * field is optional and omitted fields are left alone, which is what lets the
 * prime step save without touching the recall answers that do not exist yet.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string; ordinal: string } },
) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ordinal = ordinalOf(params.ordinal);
  if (ordinal === null) return NextResponse.json({ error: "Bad section" }, { status: 400 });

  const book = await getBook(userId, params.slug);
  if (!book) return NextResponse.json({ error: "No such book" }, { status: 404 });
  const closed = notOpenProblem(book.status);
  if (closed) return NextResponse.json({ error: closed }, { status: 409 });

  const sections = await listBookSections(userId, params.slug);
  const section = sections.find((s) => s.ordinal === ordinal && s.kind !== "group");
  if (!section) return NextResponse.json({ error: "No such section" }, { status: 404 });

  const body = (await request.json().catch(() => null)) ?? {};

  // The reading day is computed on the device, like a habit completion: which
  // evening you read on must not change with the timezone it is read back in.
  const localDate = isValidLocalDate(body.localDate)
    ? body.localDate
    : new Date().toISOString().slice(0, 10);

  const existing = await getBookSession(userId, params.slug, ordinal);
  const session =
    existing ??
    (await openBookSession({
      userId,
      clientId: body.clientId ?? crypto.randomUUID(),
      bookClientId: params.slug,
      sectionOrdinal: ordinal,
      localDate,
    }));

  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

  await updateBookSession({
    userId,
    clientId: session.client_id,
    plannedPages: num(body.plannedPages),
    completedPages: num(body.completedPages),
    readingMinutes: num(body.readingMinutes),
    // The difficulty you felt, on the 1-5 the reading template asks for. Worth
    // keeping beside the answer score: where you felt lost and where you were
    // lost come apart more often than people expect.
    difficulty: num(body.difficulty),
    expectation: str(body.expectation),
    priorBelief: str(body.priorBelief),
    centralClaim: str(body.centralClaim),
    ideaOne: str(body.ideaOne),
    ideaTwo: str(body.ideaTwo),
    ideaThree: str(body.ideaThree),
    strongestPassage: str(body.strongestPassage),
    disagreement: str(body.disagreement),
    connection: str(body.connection),
    connectionEntryClientId: str(body.connectionEntryClientId) ?? null,
    practicalApplication: str(body.practicalApplication),
    carriedQuestion: str(body.carriedQuestion),
  });

  // Marking the reading done is part of the same save rather than its own
  // round trip, because the step that follows it is closed book and the page
  // has to stop showing the text's fields the moment it is set.
  if (body.markRead === true) await markSectionRead(userId, session.client_id);

  const workout = await getSectionWorkout(userId, params.slug, ordinal);
  return NextResponse.json({ workout });
}
