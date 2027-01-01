import type { McpServer } from "@modelcontextprotocol/server";
import {
  calendarSlotsBetween,
  completionFor,
  completionsForDate,
  completionsForHabit,
  getMoneySettings,
  insertEntry,
  listEntries,
  listHabits,
  listHabitVersions,
  listMoneyAccounts,
  listMoneyEntries,
  listMoneySubscriptions,
  listPeople,
  listPersonNotes,
  listProjects,
  listWorkNotes,
  loadRoadmaps,
  upsertCalendarSlot,
  upsertHabitCompletion,
  upsertMoneyEntry,
  upsertPersonNote,
  upsertWorkNote,
  type CalendarSlotRow,
  type EntryRow,
} from "@/lib/db";
import { isSlotHour, readSlot, weekDays, weekStart } from "@/lib/calendar";
import { buildHabitViews, byTimeThenCreated, currentVersion, toIsoDay } from "@/lib/habits";
import { goalOfVersion, goalStatus, progressLine, type GoalLogs } from "@/lib/habitGoal";
import {
  CASH,
  DEFAULT_WEEKLY_BUDGET,
  INCOME_CATEGORIES,
  SPEND_CATEGORIES,
  budgetFor,
  formatMoney,
  isSpend,
  readEntry,
  summarize,
  weekLimit,
  weekStartOf,
} from "@/lib/money";
import { buildRoadmapViews, dueNext } from "@/lib/roadmap";
import { applyNodeAction } from "@/lib/roadmapActions";
import { loadThemeViews } from "@/lib/themeState";
import { setThemeItemDone } from "@/lib/themesDb";
import type { ThemeView } from "@/lib/themes";
import { isDone, leafDone, leaves, routineStreak, stepsLeft, timeLabel } from "@/lib/routines";
import { recomputeRoutineChecks, routineWorld } from "@/lib/routinesDb";
import { tickStep } from "@/lib/routineActions";
import { addDays, parseHour, resolveDay, resolveToday, shortDay } from "@/lib/mcp/dates";
import { findOne, listNames } from "@/lib/mcp/match";
import * as S from "@/lib/mcp/schemas";

// The tools Claude gets. Every write goes through the same lib/db.ts helper
// the website uses, so seq is bumped and the phone pulls the change on its
// next sync. Replies are a few plain lines: Claude (and, in the app, a voice)
// reads them back, so no tables and no ids. Nothing here deletes, and nothing
// touches the account or the Wardrobe. Arguments are never logged.

type Reply = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (text: string): Reply => ({ content: [{ type: "text", text }] });
const fail = (text: string): Reply => ({ content: [{ type: "text", text }], isError: true });

const clip = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const pad2 = (n: number) => String(n).padStart(2, "0");
const title = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Runs a tool body; a thrown error becomes a short reply. Only the tool's name is logged. */
function guard<A>(name: string, body: (args: A) => Promise<Reply>): (args: A) => Promise<Reply> {
  return async (args) => {
    try {
      return await body(args);
    } catch (error) {
      console.error(`mcp tool ${name} failed: ${error instanceof Error ? error.name : "error"}`);
      return fail("Something went wrong on Anchor's side. Nothing more was changed; try again in a moment.");
    }
  };
}

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

export function registerAnchorTools(server: McpServer, userId: number): void {
  // ---- lessons ----------------------------------------------------------------

  server.registerTool(
    "search_lessons",
    {
      title: "Search lessons",
      description: "Find the owner's lessons and quotes by words in them, or list the newest. Returns a few short lines.",
      inputSchema: S.searchLessonsInput,
      annotations: READ,
    },
    guard("search_lessons", async ({ query, limit }) => {
      const entries = await listEntries(userId);
      const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const hits = words.length
        ? entries.filter((e) => {
            const hay = `${e.lesson} ${e.quote} ${e.author ?? ""}`.toLowerCase();
            return words.every((w) => hay.includes(w));
          })
        : entries;
      if (hits.length === 0) return ok(query ? `No lesson mentions "${query}".` : "No lessons yet.");
      const lines = hits.slice(0, limit).map(lessonLine);
      const more = hits.length > limit ? `\n(${hits.length - limit} more match.)` : "";
      return ok(lines.join("\n") + more);
    }),
  );

  server.registerTool(
    "random_quote",
    {
      title: "Random quote",
      description: "One of the owner's own quotes at random, with its lesson.",
      inputSchema: S.randomQuoteInput,
      annotations: READ,
    },
    guard("random_quote", async () => {
      const live = (await listEntries(userId)).filter((e) => !e.retired);
      if (live.length === 0) return ok("No quotes yet.");
      return ok(lessonLine(live[Math.floor(Math.random() * live.length)]));
    }),
  );

  server.registerTool(
    "add_lesson",
    {
      title: "Add lesson",
      description: "Save a new lesson with its quote. It goes straight into the review queue and syncs to the phone.",
      inputSchema: S.addLessonInput,
      annotations: WRITE,
    },
    guard("add_lesson", async ({ quote, lesson, author, source }) => {
      await insertEntry({
        userId,
        clientId: crypto.randomUUID(),
        quote,
        lesson,
        author: author || null,
        origin: "claude",
        source,
      });
      return ok(`Saved: "${clip(quote, 80)}". It is in the review queue.`);
    }),
  );

  // ---- habits -------------------------------------------------------------------

  server.registerTool(
    "list_habits",
    {
      title: "List habits",
      description: "The owner's habits with whether each is done today and, for habits with a goal, the progress.",
      inputSchema: S.listHabitsInput,
      annotations: READ,
    },
    guard("list_habits", async ({ localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const views = await habitViews(userId, today);
      if (views.length === 0) return ok("No habits yet.");
      const lines = await Promise.all(
        views.map(async (h) => {
          const mark = h.done ? "✓" : "○";
          const at = h.atTime ? ` (${h.atTime.slice(0, 5)})` : "";
          const goal = h.goal ? ` · ${progressLine(h.goal, goalStatus(h.goal, await goalLogs(userId, h.clientId), today))}` : "";
          return `${mark} ${h.title}${at}${goal}`;
        }),
      );
      const done = views.filter((h) => h.done).length;
      return ok(`${shortDay(today)}: ${done} of ${views.length} done.\n${lines.join("\n")}`);
    }),
  );

  server.registerTool(
    "log_habit",
    {
      title: "Log habit",
      description: "Tick a habit for a day, or record the day's amount for a habit with a goal (e.g. 12 pages). done=false un-ticks.",
      inputSchema: S.logHabitInput,
      annotations: WRITE,
    },
    guard("log_habit", async ({ habit, amount, done, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const views = await habitViews(userId, today);
      const match = findOne(views, habit, (h) => h.title);
      if (match.kind === "none") return fail(`No habit matches "${habit}". Habits: ${listNames(views.map((h) => h.title), 8)}.`);
      if (match.kind === "many") return fail(`"${habit}" matches ${listNames(match.items.map((h) => h.title))}. Which one?`);
      return ok(await tickHabit(userId, match.item, today, done, amount));
    }),
  );

  // ---- money ------------------------------------------------------------------------

  server.registerTool(
    "add_money",
    {
      title: "Add expense or income",
      description: "Note one expense or one income, in lira. Syncs to the phone's Money tab.",
      inputSchema: S.addMoneyInput,
      annotations: WRITE,
    },
    guard("add_money", async ({ kind, amount, category, account, note, day, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const date = day ? resolveDay(day, today) : today;
      if (!date) return fail(`"${day}" is not a day I can read. Use "today", a weekday or yyyy-mm-dd.`);
      const income = kind === "income";

      const accounts = await listMoneyAccounts(userId);
      const names = accounts.length ? accounts.map((a) => a.name) : [CASH];
      let accountName = names[0];
      if (account) {
        const match = findOne(names, account, (n) => n);
        if (match.kind === "many") return fail(`"${account}" matches ${listNames(match.items)}. Which account?`);
        if (match.kind === "none") return fail(`No account called "${account}". Accounts: ${listNames(names, 8)}.`);
        accountName = match.item;
      }
      const known = income ? INCOME_CATEGORIES : SPEND_CATEGORIES;
      const categoryName = category
        ? (known.find((c) => c.toLowerCase() === category.toLowerCase()) ?? title(category))
        : "Other";

      const now = new Date().toISOString();
      const entry = readEntry(
        {
          clientId: crypto.randomUUID(),
          amountMinor: Math.round(amount * 100),
          income,
          category: categoryName,
          account: accountName,
          toAccount: null,
          note: note || null,
          localDate: date,
          deletedAt: null,
        },
        now,
      );
      if (!entry) return fail("That entry does not add up; check the amount and the day.");
      await upsertMoneyEntry({ userId, ...entry });

      const head = `${income ? "Income" : "Spent"} ${formatMoney(entry.amountMinor)} · ${categoryName} · ${accountName} · ${shortDay(date)}.`;
      if (income) return ok(head);
      const budget = await weekBudget(userId, today);
      return ok(`${head} Left this week: ${formatMoney(budget.weekLeft)}.`);
    }),
  );

  server.registerTool(
    "money_summary",
    {
      title: "Spending summary",
      description: "How much was spent this budget week (Friday to Thursday) or this month, against the budget, with the biggest categories.",
      inputSchema: S.moneySummaryInput,
      annotations: READ,
    },
    guard("money_summary", async ({ period, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const entries = await listMoneyEntries(userId);
      const dayOf = (e: { local_date: unknown }) => toIsoDay(e.local_date);
      const rows = entries.map((e) => ({ ...e, local_date: dayOf(e) }));

      if (period === "week") {
        const start = weekStartOf(today);
        const budget = await weekBudget(userId, today, rows);
        const week = rows.filter((e) => isSpend(e) && e.local_date >= start && e.local_date <= addDays(start, 6));
        return ok(
          [
            `Week ${shortDay(start)} – ${shortDay(addDays(start, 6))}: spent ${formatMoney(budget.spentWeek)} of ${formatMoney(budget.limit)}.`,
            `Left: ${formatMoney(budget.weekLeft)} for ${budget.daysLeft} day${budget.daysLeft === 1 ? "" : "s"}; today ${formatMoney(budget.todayLeft)} (spent ${formatMoney(budget.spentToday)} today).`,
            topCategories(week),
          ]
            .filter(Boolean)
            .join("\n"),
        );
      }

      const month = today.slice(0, 7);
      const subs = await listMoneySubscriptions(userId);
      const sum = summarize(rows, subs, month);
      const mine = rows.filter((e) => isSpend(e) && e.local_date.startsWith(month));
      return ok(
        [
          `${monthName(month)}: spent ${formatMoney(sum.spent)}, income ${formatMoney(sum.income)}, net ${formatMoney(sum.net)}.`,
          sum.subscriptions ? `Subscriptions due this month: ${formatMoney(sum.subscriptions)} (net after them ${formatMoney(sum.afterSubscriptions)}).` : "",
          topCategories(mine),
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }),
  );

  // ---- calendar -------------------------------------------------------------------

  server.registerTool(
    "get_calendar",
    {
      title: "Get calendar",
      description: "What is planned (and done) on a day or in its week. The calendar has hours 09:00–23:00 and one line for the whole day; weeks run Friday to Thursday.",
      inputSchema: S.getCalendarInput,
      annotations: READ,
    },
    guard("get_calendar", async ({ day, range, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const date = day ? resolveDay(day, today) : today;
      if (!date) return fail(`"${day}" is not a day I can read.`);
      const days = range === "week" ? weekDays(weekStart(date)) : [date];
      const slots = (await calendarSlotsBetween(userId, days[0], days[days.length - 1])).filter((s) => s.plan || s.actual);
      const blocks = days
        .map((d) => {
          const mine = slots.filter((s) => toIsoDay(s.local_date) === d);
          if (mine.length === 0) return range === "day" ? `${shortDay(d)}: nothing planned.` : "";
          return `${shortDay(d)}:\n${mine.map(slotLine).join("\n")}`;
        })
        .filter(Boolean);
      if (blocks.length === 0) return ok(`Nothing planned in the week of ${shortDay(days[0])}.`);
      return ok(blocks.join("\n"));
    }),
  );

  server.registerTool(
    "plan_calendar",
    {
      title: "Plan calendar",
      description:
        'Put plans into calendar hours, e.g. "Tuesday 18:00 gym". Several at once. Times outside 09:00–23:00, or no time, go on the day\'s own line. By default a plan is added beside one already there.',
      inputSchema: S.planCalendarInput,
      annotations: WRITE,
    },
    guard("plan_calendar", async ({ slots, replace, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const wanted: { date: string; hour: number | null; plan: string }[] = [];
      for (const s of slots) {
        const date = resolveDay(s.day, today);
        if (!date) return fail(`"${s.day}" is not a day I can read. Nothing was planned.`);
        let hour: number | null = null;
        let plan = s.plan;
        if (s.time) {
          const h = parseHour(s.time);
          if (h === null) return fail(`"${s.time}" is not a time I can read. Nothing was planned.`);
          if (isSlotHour(h)) hour = h;
          else plan = `${pad2(h)}:00 ${plan}`;
        }
        wanted.push({ date, hour, plan });
      }

      const dates = wanted.map((w) => w.date).sort();
      const existing = await calendarSlotsBetween(userId, dates[0], dates[dates.length - 1]);
      const now = new Date().toISOString();
      const written: string[] = [];
      // Two plans for the same hour in one call meet on one row.
      const pending = new Map<string, CalendarSlotRow | { plan: string; actual: string; done: boolean }>();
      for (const w of wanted) {
        const key = `${w.date}@${w.hour}`;
        const before =
          pending.get(key) ?? existing.find((s) => toIsoDay(s.local_date) === w.date && (s.hour ?? null) === w.hour);
        const old = before?.plan?.trim() ?? "";
        const plan = replace || !old ? w.plan : old.toLowerCase().includes(w.plan.toLowerCase()) ? old : `${old} · ${w.plan}`;
        const slot = readSlot({ localDate: w.date, hour: w.hour, plan, actual: before?.actual ?? "", done: plan === old && (before?.done ?? false) }, now);
        if (!slot) return fail(`The plan for ${shortDay(w.date)} is too long.`);
        await upsertCalendarSlot({ userId, ...slot });
        pending.set(key, { plan: slot.plan, actual: slot.actual, done: slot.done });
        written.push(`${shortDay(w.date)} ${w.hour === null ? "(day)" : `${pad2(w.hour)}:00`} ${slot.plan}`);
      }
      return ok(`Planned:\n${written.join("\n")}`);
    }),
  );

  server.registerTool(
    "mark_calendar_done",
    {
      title: "Mark calendar plan done",
      description: "Tick a planned hour (or the day's line) as done, optionally noting what actually happened.",
      inputSchema: S.markCalendarDoneInput,
      annotations: WRITE,
    },
    guard("mark_calendar_done", async ({ day, time, actual, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const date = day ? resolveDay(day, today) : today;
      if (!date) return fail(`"${day}" is not a day I can read.`);
      let hour: number | null = null;
      if (time) {
        const h = parseHour(time);
        if (h === null || !isSlotHour(h)) return fail(`"${time}" is not a calendar hour (09:00–23:00).`);
        hour = h;
      }
      const slots = await calendarSlotsBetween(userId, date, date);
      const slot = slots.find((s) => (s.hour ?? null) === hour);
      if (!slot?.plan?.trim() && !actual) {
        const planned = slots.filter((s) => s.plan.trim()).map(slotLine);
        return fail(
          `Nothing is planned ${hour === null ? "on the day line" : `at ${pad2(hour)}:00`} on ${shortDay(date)}.` +
            (planned.length ? ` Planned that day:\n${planned.join("\n")}` : ""),
        );
      }
      const written = readSlot(
        { localDate: date, hour, plan: slot?.plan ?? "", actual: actual ?? slot?.actual ?? "", done: true },
        new Date().toISOString(),
      );
      if (!written) return fail("That note is too long.");
      await upsertCalendarSlot({ userId, ...written });
      const at = hour === null ? "day line" : `${pad2(hour)}:00`;
      return ok(written.done ? `Done: ${shortDay(date)} ${at} ${written.plan}.` : `Noted for ${shortDay(date)} ${at}: ${written.actual}.`);
    }),
  );

  // ---- work & people ----------------------------------------------------------------

  server.registerTool(
    "add_work_note",
    {
      title: "Add work note",
      description: "Add lines to today's work note (the general one, or a project's). Only today can be written.",
      inputSchema: S.addWorkNoteInput,
      annotations: WRITE,
    },
    guard("add_work_note", async ({ text, project, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      let projectClientId: string | null = null;
      let projectName = "the general note";
      if (project) {
        const projects = (await listProjects(userId)).filter((p) => p.deleted_at === null && p.finished_at === null);
        const match = findOne(projects, project, (p) => p.name);
        if (match.kind === "none") return fail(`No open project matches "${project}". Projects: ${listNames(projects.map((p) => p.name), 8) || "none"}.`);
        if (match.kind === "many") return fail(`"${project}" matches ${listNames(match.items.map((p) => p.name))}. Which one?`);
        projectClientId = match.item.client_id;
        projectName = match.item.name;
      }
      const notes = await listWorkNotes({ userId, from: today, to: today });
      const existing = notes.find((n) => (n.project_client_id ?? null) === projectClientId);
      const body = existing?.body.trim() ? `${existing.body.trimEnd()}\n${text}` : text;
      await upsertWorkNote({
        userId,
        clientId: existing?.client_id ?? crypto.randomUUID(),
        projectClientId,
        localDate: today,
        body,
      });
      return ok(`Added to ${projectName} for ${shortDay(today)}.`);
    }),
  );

  server.registerTool(
    "add_person_note",
    {
      title: "Add person note or reminder",
      description: "Add a line to a person's notes. With reminder=true (the default) it joins the lines the daily people reminder rotates through.",
      inputSchema: S.addPersonNoteInput,
      annotations: WRITE,
    },
    guard("add_person_note", async ({ person, text, reminder }) => {
      const people = (await listPeople(userId)).filter((p) => p.archived_at === null);
      const match = findOne(people, person, (p) => p.name);
      if (match.kind === "none") return fail(`No one matches "${person}".`);
      if (match.kind === "many") return fail(`"${person}" matches ${listNames(match.items.map((p) => p.name))}. Who?`);
      const who = match.item;
      const roots = (await listPersonNotes(userId)).filter(
        (n) => n.person_client_id === who.client_id && n.deleted_at === null && n.parent_client_id === null,
      );
      const position = roots.reduce((max, n) => Math.max(max, n.position), -1) + 1;
      await upsertPersonNote({
        userId,
        clientId: crypto.randomUUID(),
        personClientId: who.client_id,
        parentClientId: null,
        title: text.replace(/^#+\s*/, ""),
        position,
        reminder,
      });
      return ok(`Added to ${who.name}${reminder ? " as a reminder" : ""}.`);
    }),
  );

  // ---- goals ----------------------------------------------------------------------

  server.registerTool(
    "list_goals",
    {
      title: "List goals",
      description: "The owner's roadmaps (goals) with progress and what is due next. Name a roadmap for its next steps.",
      inputSchema: S.listGoalsInput,
      annotations: READ,
    },
    guard("list_goals", async ({ roadmap, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const views = buildRoadmapViews(await loadRoadmaps(userId), today);
      if (views.length === 0) return ok("No roadmaps yet.");
      if (!roadmap) {
        return ok(
          views
            .map((v) => {
              const next = dueNext(v.nodes)[0];
              const active = v.activeCount ? `, ${v.activeCount} in progress` : "";
              const due = next ? `; next: ${next.title}${next.due ? ` (due ${shortDay(next.due)})` : ""}` : "";
              return `${v.title}: ${Math.round(v.progress * 100)}% (${v.doneCount}/${v.nodeCount} steps${active})${due}`;
            })
            .join("\n"),
        );
      }
      const match = findOne(views, roadmap, (v) => v.title);
      if (match.kind === "none") return fail(`No roadmap matches "${roadmap}". Roadmaps: ${listNames(views.map((v) => v.title))}.`);
      if (match.kind === "many") return fail(`"${roadmap}" matches ${listNames(match.items.map((v) => v.title))}. Which one?`);
      const v = match.item;
      const active = v.nodes.filter((n) => n.state === "active").map((n) => `▶ ${n.title}`);
      const next = dueNext(v.nodes)
        .filter((n) => n.state !== "active")
        .slice(0, 5)
        .map((n) => `○ ${n.title}${n.due ? ` (due ${shortDay(n.due)})` : ""}${n.state === "locked" ? " · locked" : ""}`);
      return ok(
        [`${v.title}: ${Math.round(v.progress * 100)}% (${v.doneCount}/${v.nodeCount} steps).`, ...active, ...next].join("\n"),
      );
    }),
  );

  server.registerTool(
    "mark_step_done",
    {
      title: "Mark roadmap step done",
      description: "Mark one roadmap step done. It also writes its line into today's work note, as the website does.",
      inputSchema: S.markStepDoneInput,
      annotations: WRITE,
    },
    guard("mark_step_done", async ({ step, roadmap, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      let views = buildRoadmapViews(await loadRoadmaps(userId), today);
      if (roadmap) {
        const match = findOne(views, roadmap, (v) => v.title);
        if (match.kind === "none") return fail(`No roadmap matches "${roadmap}".`);
        if (match.kind === "many") return fail(`"${roadmap}" matches ${listNames(match.items.map((v) => v.title))}. Which one?`);
        views = [match.item];
      }
      const all = views.flatMap((v) => v.nodes.map((n) => ({ ...n, roadmap: v.title })));
      const open = all.filter((n) => n.state !== "done");
      const match = findOne(open, step, (n) => n.title);
      if (match.kind === "none") {
        const doneMatch = findOne(all, step, (n) => n.title);
        if (doneMatch.kind === "one") return ok(`"${doneMatch.item.title}" is already done.`);
        return fail(`No step matches "${step}".`);
      }
      if (match.kind === "many") {
        return fail(`"${step}" matches ${listNames(match.items.map((n) => `${n.title} (${n.roadmap})`))}. Which one?`);
      }
      const node = match.item;
      const result = await applyNodeAction({ userId, nodeClientId: node.clientId, action: "done", localDate: today, enforceLimit: true });
      if (!result.ok) return fail(`Could not mark "${node.title}" done: ${result.error}`);
      return ok(`Done: ${node.title} (${node.roadmap}).`);
    }),
  );

  // ---- themes ------------------------------------------------------------------
  // A theme is a roadmap (same client id) with its books and videos, so its
  // steps are marked with mark_step_done; these cover the rest.

  server.registerTool(
    "list_themes",
    {
      title: "List themes",
      description: "The owner's themes (at most 3 active; e.g. University) with progress, the current block, and, for one named theme, its next steps, books and videos.",
      inputSchema: S.listThemesInput,
      annotations: READ,
    },
    guard("list_themes", async ({ theme, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const themes = await loadThemeViews(userId, today);
      if (themes.length === 0) return ok("No themes yet.");
      if (!theme) return ok(themes.map(themeLine).join("\n"));
      const match = findOne(themes, theme, (t) => t.title);
      if (match.kind === "none") return fail(`No theme matches "${theme}". Themes: ${listNames(themes.map((t) => t.title))}.`);
      if (match.kind === "many") return fail(`"${theme}" matches ${listNames(match.items.map((t) => t.title))}. Which one?`);
      const t = match.item;
      const steps = [
        ...t.roadmap.nodes.filter((n) => n.state === "active").map((n) => `▶ ${n.title}`),
        ...dueNext(t.roadmap.nodes)
          .filter((n) => n.state !== "active")
          .slice(0, 3)
          .map((n) => `○ ${n.title}${n.due ? ` (due ${shortDay(n.due)})` : ""}`),
      ];
      const books = t.books
        .filter((b) => !b.done)
        .slice(0, 3)
        .map((b) => `Book: ${b.title}${b.chapters.length ? ` (${b.chaptersDone}/${b.chapters.length} chapters)` : ""}`);
      const videos = t.videos.filter((v) => !v.done).slice(0, 3).map((v) => `Video: ${v.title}`);
      return ok([themeLine(t), ...steps, ...books, ...videos].join("\n"));
    }),
  );

  server.registerTool(
    "mark_theme_item_done",
    {
      title: "Mark book, chapter or video done",
      description: "Mark a theme's book, chapter or video done for today. (Roadmap steps use mark_step_done.)",
      inputSchema: S.markThemeItemDoneInput,
      annotations: WRITE,
    },
    guard("mark_theme_item_done", async ({ item, theme, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      let themes = await loadThemeViews(userId, today);
      if (theme) {
        const match = findOne(themes, theme, (t) => t.title);
        if (match.kind === "none") return fail(`No theme matches "${theme}".`);
        if (match.kind === "many") return fail(`"${theme}" matches ${listNames(match.items.map((t) => t.title))}. Which one?`);
        themes = [match.item];
      }
      const all = themes.flatMap((t) => [
        ...t.books.flatMap((b) => [{ ...b, theme: t.title }, ...b.chapters.map((c) => ({ ...c, title: `${b.title}: ${c.title}`, theme: t.title }))]),
        ...t.videos.map((v) => ({ ...v, theme: t.title })),
      ]);
      // A chapter is found by its own title as well as "Book: Chapter".
      const title = (i: (typeof all)[number]) => i.title;
      const open = all.filter((i) => !i.done);
      let match = findOne(open, item, title);
      if (match.kind === "none") match = findOne(open, item, (i) => i.title.split(": ").pop() ?? i.title);
      if (match.kind === "none") {
        const done = findOne(all, item, title);
        if (done.kind === "one") return ok(`"${done.item.title}" is already done.`);
        return fail(`No open book, chapter or video matches "${item}".`);
      }
      if (match.kind === "many") return fail(`"${item}" matches ${listNames(match.items.map((i) => i.title))}. Which one?`);
      const saved = await setThemeItemDone(userId, match.item.clientId, today);
      if (!saved) return fail(`Could not find "${match.item.title}" any more.`);
      return ok(`Done: ${match.item.title} (${match.item.theme}).`);
    }),
  );

  // ---- routines ------------------------------------------------------------------

  server.registerTool(
    "list_routines",
    {
      title: "List routines",
      description: "The owner's routines (Morning, Night, any time) with steps left today and streaks; name one for its steps.",
      inputSchema: S.listRoutinesInput,
      annotations: READ,
    },
    guard("list_routines", async ({ routine, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const r = await routineState(userId, today);
      const live = r.routines.filter((x) => x.archived_at === null);
      if (live.length === 0) return ok("No routines yet.");
      const line = (x: (typeof live)[number]) => {
        const total = leaves(r.world, x.client_id).length;
        const left = stepsLeft(r.world, x.client_id, today);
        const days = r.checks.filter((c) => c.target_client_id === x.client_id && c.kind === "routine").map((c) => toIsoDay(c.local_date));
        const streak = routineStreak(days, isDone(r.world, x.client_id, today), today);
        const state = total === 0 ? "empty" : left === 0 ? "done" : `${left} of ${total} left`;
        return `${x.name} (${timeLabel(x.time_of_day)}): ${state}${streak ? ` · ${streak}-day streak` : ""}`;
      };
      if (!routine) return ok(live.map(line).join("\n"));
      const match = findOne(live, routine, (x) => x.name);
      if (match.kind === "none") return fail(`No routine matches "${routine}". Routines: ${listNames(live.map((x) => x.name))}.`);
      if (match.kind === "many") return fail(`"${routine}" matches ${listNames(match.items.map((x) => x.name))}. Which one?`);
      const steps = leaves(r.world, match.item.client_id).map(
        (leaf) => `${leafDone(r.world, leaf, today) ? "✓" : "○"} ${r.titleOf(leaf)}`,
      );
      return ok([line(match.item), ...steps].join("\n"));
    }),
  );

  server.registerTool(
    "tick_routine_step",
    {
      title: "Tick routine step",
      description: "Tick a step inside a routine for a day (a habit inside a routine is ticked as that habit). done=false takes it back.",
      inputSchema: S.tickRoutineStepInput,
      annotations: WRITE,
    },
    guard("tick_routine_step", async ({ step, routine, done, localDate, timeZone }) => {
      const today = resolveToday(localDate, timeZone);
      const r = await routineState(userId, today);
      let scope = r.routines.filter((x) => x.archived_at === null);
      if (routine) {
        const match = findOne(scope, routine, (x) => x.name);
        if (match.kind === "none") return fail(`No routine matches "${routine}".`);
        if (match.kind === "many") return fail(`"${routine}" matches ${listNames(match.items.map((x) => x.name))}. Which one?`);
        scope = [match.item];
      }
      const seen = new Map<string, ReturnType<typeof leaves>[number]>();
      for (const x of scope) for (const leaf of leaves(r.world, x.client_id)) seen.set(leaf.key, leaf);
      const all = [...seen.values()];
      const match = findOne(all, step, r.titleOf);
      if (match.kind === "none") return fail(`No routine step matches "${step}".`);
      if (match.kind === "many") return fail(`"${step}" matches ${listNames(match.items.map(r.titleOf))}. Which one?`);
      const leaf = match.item;
      let reply: string;
      if (leaf.kind === "habit") {
        reply = await tickHabit(userId, { clientId: leaf.id, title: r.titleOf(leaf) }, today, done);
      } else {
        if (!(await tickStep(userId, leaf.id, today, done))) return fail(`Could not find "${r.titleOf(leaf)}" any more.`);
        reply = `${r.titleOf(leaf)}: ${done ? "done" : "taken back"} for ${shortDay(today)}.`;
      }
      // Say what the routine(s) holding it now look like.
      const after = await routineState(userId, today);
      const holders = scope.filter((x) => leaves(after.world, x.client_id).some((l) => l.key === leaf.key));
      const status = holders.map((x) => {
        const left = stepsLeft(after.world, x.client_id, today);
        return left === 0 ? `${x.name} is done.` : `${x.name}: ${left} left.`;
      });
      return ok([reply, ...status].join(" "));
    }),
  );
}

// ---- helpers ------------------------------------------------------------------------

function lessonLine(e: EntryRow): string {
  const by = e.author ? ` — ${e.author}` : "";
  const retired = e.retired ? " (retired)" : "";
  return `"${clip(e.quote)}"${by} · ${clip(e.lesson, 120)}${retired}`;
}

function themeLine(t: ThemeView): string {
  const state = t.status === "retired" ? " (retired)" : t.waiting ? " (waiting for a place)" : "";
  const block = t.blockTitle ? ` · now: ${t.blockTitle}` : "";
  return `${t.title}${state}: ${Math.round(t.progress * 100)}% · ${t.summary}${block}`;
}

function slotLine(s: CalendarSlotRow): string {
  const at = s.hour === null ? "Day" : `${pad2(s.hour)}:00`;
  const mark = s.done ? "✓ " : "";
  const actual = s.actual && s.actual !== s.plan ? ` (actually: ${clip(s.actual, 80)})` : "";
  return `${at} ${mark}${clip(s.plan || "—", 100)}${actual}`;
}

async function habitViews(userId: number, today: string) {
  const [habits, versions, completions] = await Promise.all([
    listHabits(userId),
    listHabitVersions(userId),
    completionsForDate(userId, today),
  ]);
  return buildHabitViews({ habits, versions, completions })
    .filter((h) => !h.archived)
    .sort(byTimeThenCreated);
}

/**
 * Ticks (or records an amount for) one habit on a day, by the same rules as
 * the website's tick (app/api/habits/[clientId]/completion), including the
 * routines that hold the habit. Returns the reply line.
 */
async function tickHabit(
  userId: number,
  h: { clientId: string; title: string },
  today: string,
  done: boolean,
  amount?: number,
): Promise<string> {
  const versions = (await listHabitVersions(userId)).filter((v) => v.habit_client_id === h.clientId);
  const version = currentVersion(versions);
  const goal = goalOfVersion(version, toIsoDay);
  let value: number | null = null;
  let ticked = done;
  if (goal) {
    const existing = await completionFor(userId, h.clientId, today);
    const logged = existing && existing.deleted_at === null ? (existing.amount ?? goal.daily) : 0;
    if (amount !== undefined) {
      value = amount > 0 ? amount : null;
      ticked = value !== null;
    } else {
      value = done ? Math.max(logged, goal.daily) : null;
    }
  }
  await upsertHabitCompletion({
    userId,
    clientId: crypto.randomUUID(),
    habitClientId: h.clientId,
    versionClientId: version?.client_id ?? null,
    localDate: today,
    deletedAt: ticked ? null : new Date().toISOString(),
    amount: value,
  });

  // A routine holding this habit may have just become done, or undone.
  await recomputeRoutineChecks(userId, today).catch(() => undefined);

  const day = shortDay(today);
  if (!ticked) return `${h.title}: taken back for ${day}.`;
  if (!goal) return `${h.title}: done for ${day}.`;
  const status = goalStatus(goal, await goalLogs(userId, h.clientId), today);
  return `${h.title}: ${value} ${goal.unit} logged for ${day}. ${progressLine(goal, status)}.`;
}

/** The routines' world for a day, plus a title for any leaf (a step's text or its habit's title). */
async function routineState(userId: number, today: string) {
  const [{ world, routines, items, checks }, habits] = await Promise.all([
    routineWorld(userId, today),
    habitViews(userId, today),
  ]);
  const stepTitle = new Map(items.map((i) => [i.client_id, i.title ?? ""]));
  const habitTitle = new Map(habits.map((h) => [h.clientId, h.title]));
  const titleOf = (leaf: { kind: string; id: string }) =>
    (leaf.kind === "habit" ? habitTitle.get(leaf.id) : stepTitle.get(leaf.id)) || "(untitled)";
  return { world, routines, items, checks, titleOf };
}

async function goalLogs(userId: number, habitClientId: string): Promise<GoalLogs> {
  const logs: GoalLogs = {};
  for (const c of await completionsForHabit(userId, habitClientId)) logs[toIsoDay(c.local_date)] = c.amount ?? null;
  return logs;
}

type SpendRow = { amount_minor: number; income: boolean; category: string; account: string; local_date: string; to_account: string | null };

async function weekBudget(userId: number, today: string, rows?: SpendRow[]) {
  const entries = rows ?? (await listMoneyEntries(userId)).map((e) => ({ ...e, local_date: toIsoDay(e.local_date) }));
  const settings = await getMoneySettings(userId);
  const limit = weekLimit(entries, settings?.weekly_budget_minor ?? DEFAULT_WEEKLY_BUDGET, settings?.monthly_budget_minor ?? 0, today);
  return budgetFor(entries, limit, today);
}

function topCategories(rows: SpendRow[]): string {
  const totals = new Map<string, number>();
  for (const e of rows) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount_minor);
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return top.length ? `Biggest: ${top.map(([c, v]) => `${c} ${formatMoney(v)}`).join(", ")}.` : "";
}

function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
