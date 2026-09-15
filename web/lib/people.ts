import type { PersonNoteRow, PersonReminderRow, PersonRow } from "@/lib/db";

// People is a mind map about someone, and it is deliberately the Work goal
// tree with two things removed.
//
// Work needs a time axis (a goal belongs to a week) and a done axis (a goal
// clears when it is called from a day). Neither applies here. A note about
// someone is not scheduled and is never finished; it is either still true or
// it is replaced. What is left is the part that mattered: an outline of any
// depth, edited with Tab and Shift+Tab, saved whole.
//
// Everything in this file is pure, so the browser can colour a line as it is
// typed and the route handler can reach the same conclusion when it saves.

/** A line written with a leading # is one the daily reminder may choose. */
export const REMINDER_SIGIL = "#";

// ---- the sigil -----------------------------------------------------------

export type ParsedNoteLine = {
  /** True when the line was written with a leading #. */
  reminder: boolean;
  /** The line without its sigil. This is what is stored. */
  title: string;
  /** Where the coloured run starts, so the editor can paint it. */
  markStart: number;
};

/**
 * `#` counts only at the start of a line.
 *
 * Work lets a `#` appear mid-sentence, because there it names a goal and the
 * rest of the line is the goal's title. Here the sigil says something about
 * the whole line — that this sentence is one worth being reminded of — so it
 * belongs at the front, where it reads as a mark on the line rather than a
 * character inside it.
 */
export function parseNoteLine(text: string): ParsedNoteLine {
  const leading = text.length - text.trimStart().length;
  const trimmed = text.trimStart();
  if (trimmed.startsWith(REMINDER_SIGIL)) {
    return {
      reminder: true,
      title: trimmed.slice(REMINDER_SIGIL.length).trim(),
      markStart: leading,
    };
  }
  return { reminder: false, title: text.trim(), markStart: -1 };
}

/** The stored shape put back the way it was typed, for the editor to show. */
export function noteLineText(note: { title: string; reminder: boolean }): string {
  return note.reminder ? `${REMINDER_SIGIL} ${note.title}` : note.title;
}

// ---- the tree ------------------------------------------------------------

export type PersonNoteNode = {
  clientId: string;
  personClientId: string;
  parentClientId: string | null;
  title: string;
  reminder: boolean;
  position: number;
  depth: number;
  children: PersonNoteNode[];
};

export function isLiveNote(note: PersonNoteRow): boolean {
  return note.deleted_at === null;
}

/**
 * Builds the forest.
 *
 * Nothing is derived on the way back up the way Work derives done-ness — a
 * branch about someone does not close when its last line closes, because
 * nothing here closes at all.
 */
export function buildNoteTree(notes: PersonNoteRow[]): PersonNoteNode[] {
  const live = notes.filter(isLiveNote);
  const byId = new Map<string, PersonNoteNode>();

  for (const row of live) {
    byId.set(row.client_id, {
      clientId: row.client_id,
      personClientId: row.person_client_id,
      parentClientId: row.parent_client_id,
      title: row.title,
      reminder: row.reminder,
      position: row.position,
      depth: 0,
      children: [],
    });
  }

  const roots: PersonNoteNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentClientId ? byId.get(node.parentClientId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const settle = (node: PersonNoteNode, depth: number) => {
    node.depth = depth;
    node.children.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
    node.children.forEach((child) => settle(child, depth + 1));
  };

  roots.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
  roots.forEach((root) => settle(root, 0));
  return roots;
}

export function flattenNotes(nodes: PersonNoteNode[]): PersonNoteNode[] {
  return nodes.flatMap((node) => [node, ...flattenNotes(node.children)]);
}

// ---- views ---------------------------------------------------------------

export type PersonView = {
  clientId: string;
  name: string;
  photoUrl: string | null;
  archived: boolean;
  position: number;
  notes: PersonNoteNode[];
  noteCount: number;
  reminderCount: number;
};

export function buildPersonViews(params: {
  people: PersonRow[];
  notes: PersonNoteRow[];
}): PersonView[] {
  return params.people
    .map((person) => {
      const notes = buildNoteTree(
        params.notes.filter((n) => n.person_client_id === person.client_id),
      );
      const flat = flattenNotes(notes);
      return {
        clientId: person.client_id,
        name: person.name,
        photoUrl: person.photo_url,
        archived: person.archived_at !== null,
        position: person.position ?? 0,
        notes,
        noteCount: flat.length,
        reminderCount: flat.filter((n) => n.reminder).length,
      };
    })
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

// ---- the rotation --------------------------------------------------------

export type DueReminder = {
  personClientId: string;
  noteClientId: string;
  personName: string;
  sentence: string;
};

/**
 * Who is reminded next, and which of their sentences goes out.
 *
 * No rotation state is stored. The answer is replayed from the delivered log
 * every time, which is what makes a reinstall pick the cycle up where it was
 * rather than starting again from the top.
 *
 * Two rounds of least-recently-used. The person longest unreminded is next —
 * someone never reminded at all outranks everyone, so a person added today
 * does not wait out the whole rotation. Within that person, the sentence
 * longest unsent, for the same reason: marking a second line should get you a
 * second sentence, not a coin toss that keeps landing on the first.
 *
 * A person with no marked line is skipped rather than reminded with their
 * name alone. Their name is not a reminder; it is a notification with nothing
 * inside it.
 */
export function nextReminder(params: {
  people: PersonView[];
  delivered: PersonReminderRow[];
}): DueReminder | null {
  const lastForPerson = new Map<string, string>();
  const lastForNote = new Map<string, string>();
  for (const row of params.delivered) {
    const day = String(row.sent_on).slice(0, 10);
    const person = lastForPerson.get(row.person_client_id);
    if (!person || day > person) lastForPerson.set(row.person_client_id, day);
    const note = lastForNote.get(row.note_client_id);
    if (!note || day > note) lastForNote.set(row.note_client_id, day);
  }

  // "" sorts before any real date, so never-sent wins on both rounds.
  const candidates = params.people
    .filter((person) => !person.archived && person.reminderCount > 0)
    .sort((a, b) => {
      const left = lastForPerson.get(a.clientId) ?? "";
      const right = lastForPerson.get(b.clientId) ?? "";
      return left.localeCompare(right) || a.position - b.position;
    });

  const person = candidates[0];
  if (!person) return null;

  const sentences = flattenNotes(person.notes)
    .filter((note) => note.reminder && note.title.trim() !== "")
    .sort((a, b) => {
      const left = lastForNote.get(a.clientId) ?? "";
      const right = lastForNote.get(b.clientId) ?? "";
      return left.localeCompare(right) || a.position - b.position;
    });

  const sentence = sentences[0];
  if (!sentence) return null;

  return {
    personClientId: person.clientId,
    noteClientId: sentence.clientId,
    personName: person.name,
    sentence: sentence.title,
  };
}
