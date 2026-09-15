// Pins down the rotation that decides who is reminded, and with which line.
//
// The rule is implemented twice -- here in lib/people.ts, and again on the
// phone in people/Rotation.kt -- because the reminder has to be able to fire
// on a device that has not spoken to the website today. That is a real cost,
// paid the same way the review ladder pays it: neither side stores any
// rotation state, both replay the same delivered log, so the only thing that
// can put them out of step is one of them changing its mind about the rule.
//
// So the rule is asserted rather than described. Every case below has a
// counterpart in Rotation.kt, and the two orderings are written the same way
// on purpose: least-recently-used on the person, then on the line, with
// never-sent sorting first in both.
import assert from "node:assert/strict";
import { buildPersonViews, nextReminder, parseNoteLine, noteLineText } from "../lib/people.ts";

let personSeq = 0;
let noteSeq = 0;

function person(name, overrides = {}) {
  personSeq += 1;
  return {
    id: personSeq,
    seq: personSeq,
    user_id: 1,
    client_id: overrides.clientId ?? `p${personSeq}`,
    name,
    photo_url: null,
    position: overrides.position ?? personSeq,
    archived_at: overrides.archivedAt ?? null,
    deleted_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function note(personClientId, title, overrides = {}) {
  noteSeq += 1;
  return {
    id: noteSeq,
    seq: noteSeq,
    user_id: 1,
    client_id: overrides.clientId ?? `n${noteSeq}`,
    person_client_id: personClientId,
    parent_client_id: overrides.parentClientId ?? null,
    title,
    position: overrides.position ?? noteSeq,
    reminder: overrides.reminder ?? true,
    deleted_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function delivered(personClientId, noteClientId, sentOn) {
  return {
    id: 0,
    seq: 0,
    user_id: 1,
    client_id: `r-${personClientId}-${sentOn}`,
    person_client_id: personClientId,
    note_client_id: noteClientId,
    sent_on: sentOn,
    created_at: `${sentOn}T19:00:00Z`,
  };
}

const due = (people, notes, log = []) =>
  nextReminder({ people: buildPersonViews({ people, notes }), delivered: log });

// ---- the sigil ----------------------------------------------------------
// `#` counts only at the start of a line. Work lets one appear mid-sentence
// because there it names a goal and takes the rest of the line with it; here
// it says something about the whole line, so it belongs at the front.

assert.deepEqual(parseNoteLine("# Goes quiet when tired"), {
  reminder: true,
  title: "Goes quiet when tired",
  markStart: 0,
});
assert.equal(parseNoteLine("Likes # symbols").reminder, false);
assert.equal(parseNoteLine("Likes # symbols").title, "Likes # symbols");
assert.equal(parseNoteLine("   # indented").reminder, true);
assert.equal(parseNoteLine("   # indented").markStart, 3);

// The stored shape goes back to the editor the way it was typed, or a save
// would quietly strip the mark off every marked line it round-tripped.
assert.equal(noteLineText({ title: "Long walks", reminder: true }), "# Long walks");
assert.equal(noteLineText({ title: "Long walks", reminder: false }), "Long walks");

// ---- who is next --------------------------------------------------------

{
  // Nobody, when nothing is marked. A person's name on its own is a
  // notification with nothing inside it, so they are skipped rather than sent.
  const a = person("Ayşe");
  assert.equal(due([a], [note(a.client_id, "Long walks", { reminder: false })]), null);
  assert.equal(due([a], []), null);
}

{
  // Never-reminded outranks everyone, so someone added today does not wait
  // out the whole cycle before their first turn.
  const a = person("Ayşe", { clientId: "a", position: 0 });
  const b = person("Bora", { clientId: "b", position: 1 });
  const notes = [
    note("a", "Asks before helping", { clientId: "na" }),
    note("b", "Hates surprise plans", { clientId: "nb" }),
  ];
  const log = [delivered("a", "na", "2026-09-01")];
  assert.equal(due([a, b], notes, log).personClientId, "b");
}

{
  // Longest unreminded, when everyone has had a turn.
  const a = person("Ayşe", { clientId: "a", position: 0 });
  const b = person("Bora", { clientId: "b", position: 1 });
  const notes = [note("a", "One", { clientId: "na" }), note("b", "Two", { clientId: "nb" })];
  const log = [
    delivered("a", "na", "2026-09-01"),
    delivered("b", "nb", "2026-09-02"),
  ];
  assert.equal(due([a, b], notes, log).personClientId, "a");
}

{
  // Archived people are out of the rotation. The map stays readable; it just
  // stops being something that arrives unasked.
  const a = person("Ayşe", { clientId: "a", archivedAt: "2026-08-01T00:00:00Z" });
  assert.equal(due([a], [note("a", "Anything", { clientId: "na" })]), null);
}

// ---- which line ---------------------------------------------------------

{
  // Marking a second line gets you a second sentence, not a coin toss that
  // keeps landing on the first.
  const a = person("Ayşe", { clientId: "a" });
  const notes = [
    note("a", "First", { clientId: "n1", position: 0 }),
    note("a", "Second", { clientId: "n2", position: 1 }),
  ];
  assert.equal(due([a], notes).noteClientId, "n1");
  assert.equal(due([a], notes, [delivered("a", "n1", "2026-09-01")]).noteClientId, "n2");
  assert.equal(
    due([a], notes, [
      delivered("a", "n1", "2026-09-01"),
      delivered("a", "n2", "2026-09-02"),
    ]).noteClientId,
    "n1",
  );
}

{
  // A blank marked line is not a sentence. It can be typed -- a `#` and
  // nothing after it, mid-thought -- and sending it would be sending nothing.
  const a = person("Ayşe", { clientId: "a" });
  assert.equal(due([a], [note("a", "   ", { clientId: "n1" })]), null);
}

// ---- the whole cycle ----------------------------------------------------

{
  // Two people, three sentences between them, and no state kept anywhere:
  // replaying the log is the only thing deciding what comes next.
  const a = person("Ayşe", { clientId: "a", position: 0 });
  const b = person("Bora", { clientId: "b", position: 1 });
  const notes = [
    note("a", "A one", { clientId: "a1", position: 0 }),
    note("a", "A two", { clientId: "a2", position: 1 }),
    note("b", "B one", { clientId: "b1", position: 0 }),
  ];

  const log = [];
  const seen = [];
  for (let day = 1; day <= 6; day++) {
    const next = due([a, b], notes, log);
    seen.push(next.noteClientId);
    log.push(delivered(next.personClientId, next.noteClientId, `2026-09-0${day}`));
  }

  // The people alternate, and Ayşe's two sentences take turns within her own
  // slots rather than one of them never being reached.
  assert.deepEqual(seen, ["a1", "b1", "a2", "b1", "a1", "b1"]);
}

console.log("people: all checks passed");
