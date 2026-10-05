import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import {
  endMoneySubscription,
  getMoneySettings,
  listMoneyCards,
  listMoneyEntries,
  listMoneySubscriptions,
  renameMoneyAccount,
  tombstoneMoneyCard,
  tombstoneMoneyEntry,
  upsertMoneyCard,
  upsertMoneyEntry,
  upsertMoneySettings,
  upsertMoneySubscription,
} from "@/lib/db";
import { DEFAULT_WEEKLY_BUDGET, readBudget, readCard, readEntry, readSubscription } from "@/lib/money";

// Everything the Money page needs, in one request: it is small, and the page
// recomputes its week and month figures from it in the browser, where "today"
// is the day you are standing in.
export async function GET(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [entries, subscriptions, cards, settings] = await Promise.all([
    listMoneyEntries(userId),
    listMoneySubscriptions(userId),
    listMoneyCards(userId),
    getMoneySettings(userId),
  ]);
  return NextResponse.json({
    entries,
    subscriptions,
    cards,
    weeklyBudget: settings?.weekly_budget_minor ?? DEFAULT_WEEKLY_BUDGET,
  });
}

// One write at a time, named by `op`. The server stamps every one with its own
// clock: the phone settles a conflict by the newer edit, and a browser's clock
// is not something to trust with that. (If the phone's clock is far ahead of the
// server's, a website edit made just after a phone edit can lose. Minutes of
// skew are harmless; hours are not.)
export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const now = new Date().toISOString();
  const bad = () => NextResponse.json({ error: "Bad request" }, { status: 400 });

  switch (body.op) {
    case "saveEntry": {
      // A new entry carries its own createdAt; an edit keeps the original, which
      // the upsert never overwrites.
      const entry = readEntry({ ...body, deletedAt: null }, now);
      if (!entry) return bad();
      await upsertMoneyEntry({ userId, ...entry });
      break;
    }
    case "deleteEntry": {
      if (typeof body.clientId !== "string") return bad();
      await tombstoneMoneyEntry(userId, body.clientId, now);
      break;
    }
    case "addSubscription": {
      const sub = readSubscription({ ...body, endedAt: null, deletedAt: null }, now);
      if (!sub) return bad();
      await upsertMoneySubscription({ userId, ...sub });
      break;
    }
    case "endSubscription": {
      if (typeof body.clientId !== "string") return bad();
      await endMoneySubscription(userId, body.clientId, now);
      break;
    }
    case "saveCard": {
      const card = readCard({ ...body, deletedAt: null }, now);
      if (!card) return bad();
      const live = await listMoneyCards(userId);
      // Names are how entries point at a card, so two live cards cannot share one.
      if (live.some((c) => c.client_id !== card.clientId && c.name === card.name)) {
        return NextResponse.json({ error: "A card with that name already exists." }, { status: 409 });
      }
      const before = live.find((c) => c.client_id === card.clientId);
      await upsertMoneyCard({ userId, ...card });
      // A rename carries the card's past entries and subscriptions with it, so no
      // history is left pointing at a name that no longer exists.
      if (before && before.name !== card.name) await renameMoneyAccount(userId, before.name, card.name, now);
      break;
    }
    case "deleteCard": {
      if (typeof body.clientId !== "string") return bad();
      await tombstoneMoneyCard(userId, body.clientId, now);
      break;
    }
    case "setBudget": {
      const budget = readBudget(body, now);
      if (!budget) return bad();
      await upsertMoneySettings({ userId, ...budget });
      break;
    }
    default:
      return bad();
  }
  return NextResponse.json({ ok: true });
}
