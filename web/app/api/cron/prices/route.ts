import { NextRequest, NextResponse } from "next/server";
import { ensureJarTables, goalsToWatch, recordPriceCheck } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { readPrice } from "@/lib/priceWatch";
import { notifyPriceDrop } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * The price watcher, run nightly by Vercel Cron. Reads the shop price of every
 * live, unclaimed goal that has a link, least recently checked first, and
 * writes it down. Any drop below the lowest price you have already been told
 * about is announced once, by browser push here and by the phone on its next
 * sync, so 1% counts as much as 20%.
 *
 * It spends money (a page without a machine-readable price is read by
 * Claude), so unlike the other cron route it needs CRON_SECRET: Vercel sends
 * it as a Bearer token on its own runs once the variable is set.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureJarTables();
  const goals = await goalsToWatch(60);
  const results: { goal: string; outcome: string }[] = [];
  // Three at a time: polite to the shops, and well inside the time limit.
  for (let i = 0; i < goals.length; i += 3) {
    await Promise.all(
      goals.slice(i, i + 3).map(async (g) => {
        const read = await readPrice(g.link!, g.name, g.price_minor);
        if ("error" in read) {
          await recordPriceCheck({ userId: g.user_id, clientId: g.client_id, link: g.link!, priceMinor: null, error: read.error });
          results.push({ goal: g.client_id, outcome: read.error });
          return;
        }
        const lowestTold = g.notified_price_minor ?? g.current_price_minor ?? g.price_minor;
        const dropped = read.priceMinor < lowestTold;
        await recordPriceCheck({
          userId: g.user_id,
          clientId: g.client_id,
          link: g.link!,
          priceMinor: read.priceMinor,
          error: null,
          notifiedPriceMinor: dropped ? read.priceMinor : undefined,
        });
        if (dropped) {
          const percent = Math.max(1, Math.round(((lowestTold - read.priceMinor) * 100) / lowestTold));
          await notifyPriceDrop(
            g.user_id,
            `${g.name} is ${percent}% cheaper`,
            `${formatMoney(lowestTold)} → ${formatMoney(read.priceMinor)}. Your goal ${g.slot} just got closer.`,
          ).catch(() => {});
        }
        results.push({ goal: g.client_id, outcome: dropped ? "dropped" : `ok (${read.via})` });
      }),
    );
  }
  return NextResponse.json({ checked: goals.length, results });
}
