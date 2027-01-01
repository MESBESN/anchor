// Guards the calendar rules and the Friday week. The same answers are asserted
// in CalendarMathTest.kt: if one side changes and the other does not, the
// phone and the website would put the same hour on different rows.
import assert from "node:assert/strict";
import { habitHour, HOURS, hourRange, readSlot, slotClientId, weekGoals, weekRoadmap } from "../lib/calendar.ts";
import { weekDays, weekStart } from "../lib/work.ts";

// the week runs Friday to Thursday. 2026-10-30 is a Friday.
assert.equal(weekStart("2026-10-30"), "2026-10-30");
assert.equal(weekStart("2026-11-05"), "2026-10-30"); // Thursday, same week
assert.equal(weekStart("2026-11-02"), "2026-10-30"); // Monday, same week
assert.equal(weekStart("2026-11-06"), "2026-11-06"); // next Friday
assert.equal(weekStart("2026-10-29"), "2026-10-23"); // the Thursday before
assert.equal(weekStart("2027-01-01"), "2027-01-01"); // across a year
assert.deepEqual(weekDays("2026-10-30"), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]);

// fifteen hours, 09:00 to midnight
assert.equal(HOURS.length, 15);
assert.equal(HOURS[0], 9);
assert.equal(HOURS[14], 23);
assert.equal(hourRange(9), "09:00 – 10:00");
assert.equal(hourRange(23), "23:00 – 24:00");

// a slot is named by its day and hour
assert.equal(slotClientId("2026-10-30", 9), "2026-10-30@09");
assert.equal(slotClientId("2026-10-30", 23), "2026-10-30@23");
assert.equal(slotClientId("2026-10-30", null), "2026-10-30@day");

// habits land in their hour; outside the day they go with the day
assert.equal(habitHour("09:00"), 9);
assert.equal(habitHour("14:45"), 14);
assert.equal(habitHour("23:59"), 23);
assert.equal(habitHour("07:30"), null);
assert.equal(habitHour("00:15"), null);

// reading a slot
{
  const at = "2026-10-30T10:00:00.000Z";
  assert.deepEqual(readSlot({ localDate: "2026-10-30", hour: 9, plan: " Write ", actual: "" }, at), {
    clientId: "2026-10-30@09",
    localDate: "2026-10-30",
    hour: 9,
    plan: "Write",
    actual: "",
    done: false,
    updatedAt: at,
  });
  // the tick: kept with a plan, dropped without one, refused when not a boolean
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 9, plan: "Write", actual: "", done: true }, at).done, true);
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 9, plan: "  ", actual: "", done: true }, at).done, false);
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 9, plan: "Write", actual: "", done: "yes" }, at), null);
  assert.equal(readSlot({ localDate: "2026-10-30", plan: "Note", actual: "" }, at).clientId, "2026-10-30@day");
  assert.equal(readSlot({ clientId: "2026-10-30@09", localDate: "2026-10-30", hour: 9, plan: "", actual: "", updatedAt: at }).updatedAt, at);
  // refused: hours outside the day, a client_id that is not the slot's name, bad dates, no time
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 8, plan: "", actual: "" }, at), null);
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 24, plan: "", actual: "" }, at), null);
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 9.5, plan: "", actual: "" }, at), null);
  assert.equal(readSlot({ clientId: "random", localDate: "2026-10-30", hour: 9, plan: "", actual: "" }, at), null);
  assert.equal(readSlot({ localDate: "30-10-2026", hour: 9, plan: "", actual: "" }, at), null);
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 9, plan: "x".repeat(2001), actual: "" }, at), null);
  assert.equal(readSlot({ localDate: "2026-10-30", hour: 9, plan: "", actual: "" }), null);
}

// the week's Work goals: placed this week or carried in, leaves only
{
  const project = (client_id, name, extra = {}) => ({ client_id, name, position: 0, finished_at: null, deleted_at: null, ...extra });
  const goal = (client_id, project_client_id, title, week_start, extra = {}) => ({
    client_id,
    project_client_id,
    parent_client_id: null,
    title,
    week_start,
    cleared_at: null,
    cleared_on: null,
    position: 0,
    deleted_at: null,
    ...extra,
  });
  const projects = [project("p1", "Anchor"), project("p2", "Done project", { finished_at: "2026-10-01T00:00:00Z" }), project("p3", "Quiet")];
  const goals = [
    goal("g1", "p1", "Main", null, { position: 0 }),
    goal("g2", "p1", "This week", "2026-10-30", { parent_client_id: "g1", position: 0 }),
    goal("g3", "p1", "Left open last week", "2026-10-23", { parent_client_id: "g1", position: 1 }),
    goal("g4", "p1", "Done last week", "2026-10-23", { parent_client_id: "g1", position: 2, cleared_at: "2026-10-24T00:00:00Z" }),
    goal("g5", "p1", "Next week", "2026-11-06", { parent_client_id: "g1", position: 3 }),
    goal("g6", "p2", "Finished project goal", "2026-10-30"),
    goal("g7", "p3", "Nothing this week", "2026-11-06"),
  ];
  assert.deepEqual(weekGoals(projects, goals, "2026-10-30"), [
    {
      name: "Anchor",
      goals: [
        { title: "This week", done: false, carried: false },
        { title: "Left open last week", done: false, carried: true },
      ],
    },
  ]);
}

// the roadmap: steps in progress, and deadlines inside the week with steps open
{
  const roadmaps = [
    {
      title: "Math",
      nodes: [
        { title: "Limits", state: "active" },
        { title: "Series", state: "available" },
        { title: "Proofs", state: "done" },
      ],
      categories: [
        { title: "Calculus", deadline: "2026-11-03", doneCount: 2, nodeCount: 5 },
        { title: "Algebra", deadline: "2026-11-01", doneCount: 4, nodeCount: 4 }, // all done: not due
        { title: "Geometry", deadline: "2026-11-06", doneCount: 0, nodeCount: 3 }, // next week
        { title: "Logic", deadline: "2026-10-30", doneCount: 0, nodeCount: 1 },
      ],
    },
  ];
  assert.deepEqual(weekRoadmap(roadmaps, "2026-10-30"), {
    active: [{ roadmap: "Math", title: "Limits" }],
    deadlines: [
      { roadmap: "Math", title: "Logic", date: "2026-10-30", left: 1 },
      { roadmap: "Math", title: "Calculus", date: "2026-11-03", left: 3 },
    ],
  });
}


// ---- the morning summary (CalendarMathTest.kt asserts the same text) -------
{
  const { morningSummary, morningDue, localNow, formatMinute, DEFAULT_MORNING_MINUTE } = await import("../lib/calendar.ts");
  assert.equal(morningSummary([]), null);
  assert.equal(morningSummary([{ hour: 9, plan: "  " }]), null);
  assert.deepEqual(
    morningSummary([
      { hour: 19, plan: "Gym" },
      { hour: 9, plan: "Lecture\nroom 4" },
      { hour: 14, plan: "Lesson" },
      { hour: 10, plan: "" },
    ]),
    { title: "3 things today", body: "09:00 Lecture · 14:00 Lesson · 19:00 Gym", count: 3 },
  );
  assert.deepEqual(morningSummary([{ hour: null, plan: "Pack" }, { hour: 11, plan: "Call" }]), {
    title: "2 things today",
    body: "11:00 Call · Pack",
    count: 2,
  });
  assert.equal(morningSummary([{ hour: 9, plan: "x".repeat(60) }]).body, `09:00 ${"x".repeat(39)}…`);
  assert.equal(morningSummary([{ hour: 9, plan: "Run" }]).title, "1 thing today");

  assert.equal(DEFAULT_MORNING_MINUTE, 450);
  assert.equal(formatMinute(450), "07:30");
  assert.deepEqual(localNow(new Date("2027-01-01T06:30:00Z"), "UTC"), { date: "2027-01-01", minute: 390 });
  assert.deepEqual(localNow(new Date("2027-01-01T23:30:00Z"), "Europe/Berlin"), { date: "2027-01-02", minute: 30 });

  const on = { enabled: true, minute: 450, lastSentOn: null };
  assert.equal(morningDue(on, { date: "2027-01-01", minute: 450 }), true);
  assert.equal(morningDue(on, { date: "2027-01-01", minute: 390 }), true); // an hour early
  assert.equal(morningDue(on, { date: "2027-01-01", minute: 389 }), false);
  assert.equal(morningDue(on, { date: "2027-01-01", minute: 750 }), false); // past noon-ish
  assert.equal(morningDue({ ...on, lastSentOn: "2027-01-01" }, { date: "2027-01-01", minute: 450 }), false);
  assert.equal(morningDue({ ...on, enabled: false }, { date: "2027-01-01", minute: 450 }), false);
}
console.log("calendar: ok");
