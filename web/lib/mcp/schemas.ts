import { z } from "zod";
import { isRealDay, isTimeZone } from "@/lib/mcp/dates";

// Input schemas for every MCP tool, kept apart from the handlers so they can
// be tested without a database (scripts/check-mcp.mjs). Descriptions are what
// Claude reads when it decides how to call a tool, so they say what a value
// means, not just its type.

const localDate = z
  .string()
  .refine(isRealDay, "localDate must be a real yyyy-mm-dd day")
  .optional()
  .describe("The user's today as yyyy-mm-dd. Omit to use today in timeZone.");

const timeZone = z
  .string()
  .refine(isTimeZone, "timeZone must be an IANA zone such as Europe/Istanbul")
  .optional()
  .describe("IANA time zone. Defaults to Europe/Istanbul.");

const when = { localDate, timeZone };

const dayText = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe('A day: "today", "tomorrow", a weekday such as "Tuesday" (the next one, today included), "next Tuesday", or yyyy-mm-dd.');

const timeText = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .describe('A clock time such as "18:00" or "6pm". The calendar holds whole hours from 09:00 to 23:00; omit for the line about the whole day.');

const shortText = (max: number) => z.string().trim().min(1).max(max);

// ---- lessons ----------------------------------------------------------------

export const searchLessonsInput = z.object({
  query: z.string().trim().max(200).optional().describe("Words to look for in the lesson, quote or author. Omit for the newest."),
  limit: z.number().int().min(1).max(20).default(5),
});

export const randomQuoteInput = z.object({});

export const addLessonInput = z.object({
  quote: shortText(1000).describe("The line to remember, in the owner's words or a quoted author's."),
  lesson: shortText(1000).describe("What it teaches, one sentence."),
  author: z.string().trim().max(200).optional(),
  source: z.enum(["lived", "witnessed", "learned"]).default("learned").describe("lived = it happened to me, witnessed = I saw it, learned = read or heard it."),
});

// ---- habits -------------------------------------------------------------------

export const listHabitsInput = z.object({ ...when });

export const logHabitInput = z.object({
  habit: shortText(200).describe("The habit's title, or enough of it to match one habit."),
  amount: z.number().int().min(0).max(999_999).optional().describe("For a habit with a goal: the day's whole amount (e.g. pages). 0 takes the day back."),
  done: z.boolean().default(true).describe("false un-ticks the day."),
  ...when,
});

// ---- money ------------------------------------------------------------------------

export const addMoneyInput = z.object({
  kind: z.enum(["expense", "income"]),
  amount: z
    .number()
    .positive()
    .max(999_999_999)
    .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "at most two decimals")
    .describe("In lira, e.g. 125.5"),
  category: z.string().trim().max(80).optional().describe("Expense: Food, Fast food, Transport, Bills, Shopping, Other. Income: Salary, Cashback, Bonus, Gift, Other."),
  account: z.string().trim().max(80).optional().describe("Account name. Omit for the first account (or Cash)."),
  note: z.string().trim().max(500).optional(),
  day: dayText.optional().describe("The day it happened. Omit for today."),
  ...when,
});

export const moneySummaryInput = z.object({
  period: z.enum(["week", "month"]).default("week").describe("week = the budget week (Friday to Thursday); month = the calendar month."),
  ...when,
});

// ---- calendar -------------------------------------------------------------------

export const getCalendarInput = z.object({
  day: dayText.optional().describe("Which day (or a day inside the week). Omit for today."),
  range: z.enum(["day", "week"]).default("day"),
  ...when,
});

export const planCalendarInput = z.object({
  slots: z
    .array(
      z.object({
        day: dayText,
        time: timeText.optional(),
        plan: shortText(2000).describe("What is planned, e.g. 'Gym'."),
      }),
    )
    .min(1)
    .max(30),
  replace: z.boolean().default(false).describe("true overwrites a plan already in that hour; false adds to it."),
  ...when,
});

export const markCalendarDoneInput = z.object({
  day: dayText.optional().describe("Omit for today."),
  time: timeText.optional(),
  actual: z.string().trim().max(2000).optional().describe("What actually happened, if it differs from the plan."),
  ...when,
});

// ---- work & people ---------------------------------------------------------------

export const addWorkNoteInput = z.object({
  text: shortText(4000).describe("The line(s) to add to today's work note."),
  project: z.string().trim().max(200).optional().describe("Project name. Omit for the general note."),
  ...when,
});

export const addPersonNoteInput = z.object({
  person: shortText(200).describe("The person's name, or enough of it to match one person."),
  text: shortText(500),
  reminder: z.boolean().default(true).describe("true = one of the lines the daily people reminder rotates through."),
});

// ---- goals ---------------------------------------------------------------------

export const listGoalsInput = z.object({
  roadmap: z.string().trim().max(200).optional().describe("Show one roadmap's next steps. Omit for an overview of all."),
  ...when,
});

export const markStepDoneInput = z.object({
  step: shortText(300).describe("The step's title, or enough of it to match one step."),
  roadmap: z.string().trim().max(200).optional().describe("Narrows the match to one roadmap."),
  ...when,
});

// ---- themes (a theme is a roadmap with its books and videos) -------------------

export const listThemesInput = z.object({
  theme: z.string().trim().max(200).optional().describe("Show one theme in detail: next steps, books and videos. Omit for all themes."),
  ...when,
});

export const markThemeItemDoneInput = z.object({
  item: shortText(300).describe("The book, chapter or video title, or enough of it to match one."),
  theme: z.string().trim().max(200).optional().describe("Narrows the match to one theme."),
  ...when,
});

// ---- routines -------------------------------------------------------------------

export const listRoutinesInput = z.object({
  routine: z.string().trim().max(200).optional().describe("Show one routine's steps with today's ticks. Omit for all routines."),
  ...when,
});

export const tickRoutineStepInput = z.object({
  step: shortText(300).describe("The step (or habit) inside a routine, or enough of its title to match one."),
  routine: z.string().trim().max(200).optional().describe("Narrows the match to one routine."),
  done: z.boolean().default(true).describe("false takes the tick back."),
  ...when,
});
