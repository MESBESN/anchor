// Guards the MCP server without a database: tool input validation, the date
// words Claude uses, name matching, key auth, and the protocol itself
// (initialize, tools/list, a call refused by its schema, 401s) run in-process
// against the real handler. Nothing here reaches Postgres.
import assert from "node:assert/strict";

// lib/db.ts refuses to load without a URL; nothing below ever connects.
process.env.DATABASE_URL ??= "postgres://u:p@localhost/db";

const S = await import("../lib/mcp/schemas.ts");
const { addDays, parseHour, resolveDay, resolveToday, shortDay, todayIn } = await import("../lib/mcp/dates.ts");
const { findOne } = await import("../lib/mcp/match.ts");
const { authenticateMcp, bearerKey, generateMcpKey, hashMcpKey, isMcpKeyShape, keyHint } = await import("../lib/mcp/keys.ts");

// ---- schemas -------------------------------------------------------------------

const okParse = (schema, value) => schema.safeParse(value).success;

assert.ok(okParse(S.addLessonInput, { quote: "Slow is smooth", lesson: "Rushing costs more" }));
assert.equal(S.addLessonInput.parse({ quote: "q", lesson: "l" }).source, "learned");
assert.ok(!okParse(S.addLessonInput, { quote: "   ", lesson: "l" }), "blank quote");
assert.ok(!okParse(S.addLessonInput, { quote: "q" }), "lesson required");
assert.ok(!okParse(S.addLessonInput, { quote: "q", lesson: "l", source: "dreamt" }));

assert.ok(okParse(S.logHabitInput, { habit: "Read", amount: 12 }));
assert.ok(okParse(S.logHabitInput, { habit: "Read", amount: 0 }), "0 takes the day back");
assert.ok(!okParse(S.logHabitInput, { habit: "Read", amount: -1 }));
assert.ok(!okParse(S.logHabitInput, { habit: "Read", amount: 2.5 }));
assert.ok(!okParse(S.logHabitInput, { habit: "Read", localDate: "2027-02-30" }), "not a real day");
assert.ok(!okParse(S.logHabitInput, { habit: "Read", timeZone: "Mars/Olympus" }));
assert.ok(okParse(S.logHabitInput, { habit: "Read", localDate: "2027-01-01", timeZone: "Europe/Istanbul" }));
assert.equal(S.logHabitInput.parse({ habit: "Read" }).done, true);

assert.ok(okParse(S.addMoneyInput, { kind: "expense", amount: 125.5 }));
assert.ok(okParse(S.addMoneyInput, { kind: "income", amount: 0.01 }));
assert.ok(!okParse(S.addMoneyInput, { kind: "expense", amount: 0 }));
assert.ok(!okParse(S.addMoneyInput, { kind: "expense", amount: -5 }));
assert.ok(!okParse(S.addMoneyInput, { kind: "expense", amount: 1.234 }), "at most two decimals");
assert.ok(!okParse(S.addMoneyInput, { kind: "transfer", amount: 5 }), "no transfers");

assert.equal(S.moneySummaryInput.parse({}).period, "week");
assert.ok(!okParse(S.moneySummaryInput, { period: "year" }));

assert.ok(okParse(S.planCalendarInput, { slots: [{ day: "Tuesday", time: "18:00", plan: "Gym" }] }));
assert.ok(!okParse(S.planCalendarInput, { slots: [] }), "at least one slot");
assert.ok(!okParse(S.planCalendarInput, { slots: [{ day: "Tuesday", plan: "" }] }));
assert.ok(!okParse(S.planCalendarInput, { slots: Array.from({ length: 31 }, () => ({ day: "today", plan: "x" })) }));
assert.equal(S.planCalendarInput.parse({ slots: [{ day: "today", plan: "x" }] }).replace, false);

assert.ok(okParse(S.markCalendarDoneInput, {}));
assert.ok(okParse(S.addWorkNoteInput, { text: "Shipped the MCP" }));
assert.ok(!okParse(S.addWorkNoteInput, { text: "" }));
assert.equal(S.addPersonNoteInput.parse({ person: "A", text: "Ask about the trip" }).reminder, true);
assert.ok(okParse(S.markStepDoneInput, { step: "Chapter 3", roadmap: "University" }));
assert.ok(!okParse(S.markStepDoneInput, {}));
assert.ok(okParse(S.listThemesInput, {}));
assert.ok(okParse(S.listRoutinesInput, {}));
assert.equal(S.tickRoutineStepInput.parse({ step: "Stretch" }).done, true);
assert.ok(!okParse(S.tickRoutineStepInput, { step: "" }));
assert.ok(okParse(S.markThemeItemDoneInput, { item: "Chapter 2", theme: "Communication" }));
assert.ok(!okParse(S.markThemeItemDoneInput, { item: " " }));
assert.equal(S.searchLessonsInput.parse({}).limit, 5);
assert.ok(!okParse(S.searchLessonsInput, { limit: 50 }));

// ---- dates ---------------------------------------------------------------------

// 2027-01-01 is a Friday.
const fri = "2027-01-01";
assert.equal(resolveDay("today", fri), fri);
assert.equal(resolveDay("Tomorrow", fri), "2027-01-02");
assert.equal(resolveDay("yesterday", fri), "2026-12-31");
assert.equal(resolveDay("friday", fri), fri, "a bare weekday includes today");
assert.equal(resolveDay("next friday", fri), "2027-01-08");
assert.equal(resolveDay("Tuesday", fri), "2027-01-05");
assert.equal(resolveDay("tue", fri), "2027-01-05");
assert.equal(resolveDay("thu", fri), "2027-01-07");
assert.equal(resolveDay("2027-03-04", fri), "2027-03-04");
assert.equal(resolveDay("2027-02-30", fri), null);
assert.equal(resolveDay("someday", fri), null);
assert.equal(resolveDay("t", fri), null, "too short to be a weekday");

assert.equal(parseHour("18:00"), 18);
assert.equal(parseHour("18"), 18);
assert.equal(parseHour("9:30"), 9);
assert.equal(parseHour("6pm"), 18);
assert.equal(parseHour("6:30 PM"), 18);
assert.equal(parseHour("12am"), 0);
assert.equal(parseHour("12pm"), 12);
assert.equal(parseHour("07.15"), 7);
assert.equal(parseHour("24:00"), null);
assert.equal(parseHour("13pm"), null);
assert.equal(parseHour("18:75"), null);
assert.equal(parseHour("evening"), null);

// 2026-12-31 22:30 UTC is already 2027-01-01 in Istanbul (UTC+3).
const lateUtc = new Date("2026-12-31T22:30:00Z");
assert.equal(todayIn("Europe/Istanbul", lateUtc), "2027-01-01");
assert.equal(todayIn("America/New_York", lateUtc), "2026-12-31");
assert.equal(todayIn("Not/AZone", lateUtc), "2027-01-01", "bad zone falls back to Istanbul");
assert.equal(resolveToday(undefined, undefined, lateUtc), "2027-01-01");
assert.equal(resolveToday("2026-06-15", "America/New_York", lateUtc), "2026-06-15", "localDate wins");
assert.equal(addDays("2026-12-31", 1), "2027-01-01");
assert.equal(shortDay("2027-01-05"), "Tue 5 Jan");

// ---- matching -------------------------------------------------------------------

const habits = ["Read 10 pages", "Gym", "Gym stretch", "Ayşe call", "Journal"];
const id = (s) => s;
assert.deepEqual(findOne(habits, "gym", id), { kind: "one", item: "Gym" }, "exact beats prefix");
assert.deepEqual(findOne(habits, "read", id), { kind: "one", item: "Read 10 pages" });
assert.deepEqual(findOne(habits, "ayse", id), { kind: "one", item: "Ayşe call" }, "accents folded");
assert.deepEqual(findOne(habits, "AYŞE", id), { kind: "one", item: "Ayşe call" });
assert.equal(findOne(habits, "gy", id).kind, "many");
assert.equal(findOne(habits, "swim", id).kind, "none");
assert.equal(findOne(habits, "  ", id).kind, "none");

// ---- keys and auth ----------------------------------------------------------------

const key = generateMcpKey();
assert.ok(isMcpKeyShape(key), key);
assert.ok(/^[A-Za-z0-9_-]+$/.test(key), "URL-safe, so it can ride in a path");
assert.notEqual(generateMcpKey(), key);
assert.equal(hashMcpKey(key).length, 64);
assert.equal(hashMcpKey(key), hashMcpKey(key));
assert.ok(!keyHint(key).includes(key.slice(20)), "the hint does not give the key away");
assert.ok(!isMcpKeyShape("anc_mcp_short"));
assert.ok(!isMcpKeyShape(key + "x"));
assert.equal(bearerKey(`Bearer ${key}`), key);
assert.equal(bearerKey(`bearer   ${key} `), key);
assert.equal(bearerKey("Basic abc"), null);
assert.equal(bearerKey(null), null);

const store = new Map([[hashMcpKey(key), 7]]);
let lookups = 0;
const lookup = async (h) => {
  lookups++;
  return store.get(h) ?? null;
};
const req = (headers = {}) => new Request("https://anchor.test/api/mcp/mcp", { method: "POST", headers });
assert.equal(await authenticateMcp(req({ authorization: `Bearer ${key}` }), null, lookup), 7, "bearer");
assert.equal(await authenticateMcp(req(), key, lookup), 7, "path key");
assert.equal(await authenticateMcp(req({ authorization: "Bearer nope" }), key, lookup), 7, "path wins");
assert.equal(await authenticateMcp(req({ authorization: `Bearer ${generateMcpKey()}` }), null, lookup), null, "unknown key");
lookups = 0;
assert.equal(await authenticateMcp(req(), null, lookup), null, "no key");
assert.equal(await authenticateMcp(req({ authorization: "Bearer junk" }), null, lookup), null);
assert.equal(await authenticateMcp(req(), "../../etc", lookup), null);
assert.equal(lookups, 0, "malformed keys never reach the database");

// ---- the protocol, in-process ---------------------------------------------------------

const { createMcpHandler } = await import("mcp-handler");
const { registerAnchorTools } = await import("../lib/mcp/tools.ts");
const { handleMcp } = await import("../lib/mcp/handler.ts");

const handler = createMcpHandler((server) => registerAnchorTools(server, 1), {
  serverInfo: { name: "anchor", version: "test" },
  telemetry: false,
});

const rpc = async (method, params, id = 1) => {
  const res = await handler(
    new Request("https://anchor.test/api/mcp/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  );
  const text = await res.text();
  // A stateless reply can come as JSON or as one SSE event.
  const json = text.trimStart().startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))?.slice(5);
  assert.ok(json, `no JSON-RPC body (${res.status}): ${text.slice(0, 200)}`);
  return JSON.parse(json);
};

const init = await rpc("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "check-mcp", version: "0" },
});
assert.equal(init.result?.serverInfo?.name, "anchor", JSON.stringify(init));

const list = await rpc("tools/list", {}, 2);
const names = list.result.tools.map((t) => t.name).sort();
assert.deepEqual(names, [
  "add_lesson",
  "add_money",
  "add_person_note",
  "add_work_note",
  "get_calendar",
  "list_goals",
  "list_habits",
  "list_routines",
  "list_themes",
  "log_habit",
  "mark_calendar_done",
  "mark_step_done",
  "mark_theme_item_done",
  "money_summary",
  "plan_calendar",
  "random_quote",
  "search_lessons",
  "tick_routine_step",
]);
for (const t of list.result.tools) {
  assert.ok(t.description && t.description.length > 10, `${t.name} has a description`);
  assert.equal(t.inputSchema.type, "object", `${t.name} has an object schema`);
  assert.ok(!/delete|remove|account|wardrobe/i.test(t.name), `${t.name} is not a delete/account/wardrobe tool`);
}
const plan = list.result.tools.find((t) => t.name === "plan_calendar");
assert.ok(plan.inputSchema.properties.slots, "plan_calendar takes slots");

// A call its schema refuses never reaches a handler (or the database).
const bad = await rpc("tools/call", { name: "add_money", arguments: { kind: "expense", amount: -3 } }, 3);
const refused = bad.error !== undefined || bad.result?.isError === true;
assert.ok(refused, `negative amount refused: ${JSON.stringify(bad).slice(0, 300)}`);

// No key, or a malformed one, is a 401 before any MCP work.
const noKey = await handleMcp(new Request("https://anchor.test/api/mcp/mcp", { method: "POST", body: "{}" }), null);
assert.equal(noKey.status, 401);
assert.equal(noKey.headers.get("www-authenticate"), null, "no OAuth challenge");
const junkPath = await handleMcp(new Request("https://anchor.test/api/mcp/k/x/mcp", { method: "POST", body: "{}" }), "x");
assert.equal(junkPath.status, 401);

console.log("check-mcp: ok");
