// Ten Stoic entries chosen against the four threads already in the journal:
// self-respect, getting better daily, trust and betrayal, and fear of what is
// coming. Each carries a lesson written in the second person, the way the
// existing entries are.
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });

const entries = [
  {
    quote: "You have power over your mind — not outside events. Realise this, and you will find strength.",
    author: "Marcus Aurelius",
    lesson:
      "Everything that actually belongs to you happens behind your eyes. Stop spending yourself on what was never yours to move, and you get back the strength you were leaking.",
  },
  {
    quote: "When you wake in the morning, tell yourself: the people I deal with today will be meddling, ungrateful, arrogant, dishonest, jealous and surly.",
    author: "Marcus Aurelius",
    lesson:
      "Betrayal only devastates you when you had assumed it was impossible. Expect people to be people, and their worst does not knock you over — you can still choose them, with your eyes open.",
  },
  {
    quote: "We suffer more often in imagination than in reality.",
    author: "Seneca",
    lesson:
      "Most of the dread you carry is rent paid on a house that was never built. Ask what has actually happened, right now, and watch how much of the weight has no address.",
  },
  {
    quote: "It is not that we have a short time to live, but that we waste a lot of it.",
    author: "Seneca",
    lesson:
      "You will not be given more time and you would waste that too. The question is never how long you have, it is what you were doing with the hour that just went.",
  },
  {
    quote: "No man is free who is not master of himself.",
    author: "Epictetus",
    lesson:
      "Anything you cannot say no to owns you — a habit, an opinion of you, a fear. Freedom is not having options, it is not being dragged.",
  },
  {
    quote: "Waste no more time arguing about what a good man should be. Be one.",
    author: "Marcus Aurelius",
    lesson:
      "You already know what the better version of you does. The knowing is not the hard part and it never was. Do one of those things today instead of describing it.",
  },
  {
    quote: "Difficulties strengthen the mind, as labour does the body.",
    author: "Seneca",
    lesson:
      "The thing you are avoiding is the training. A life arranged to be easy produces someone who cannot carry anything, and you will still be handed weight eventually.",
  },
  {
    quote: "The best revenge is to be unlike him who performed the injury.",
    author: "Marcus Aurelius",
    lesson:
      "Whoever wronged you does not deserve to decide who you become. Paying it back makes you their student. Staying yourself is the only answer that costs them anything.",
  },
  {
    quote: "First say to yourself what you would be; and then do what you have to do.",
    author: "Epictetus",
    lesson:
      "Decide the person before you decide the plan. Once you know who you are being, most of the choices stop being choices and just become the price.",
  },
  {
    quote: "If it is not right, do not do it; if it is not true, do not say it.",
    author: "Marcus Aurelius",
    lesson:
      "Respect is not something you argue people into. It accumulates quietly, from a long record of not bending on small things nobody was watching.",
  },
];

const userId = Number(process.argv[2]);
if (!Number.isFinite(userId)) {
  console.error("usage: node seed-stoics.mjs <userId>");
  process.exit(1);
}

let inserted = 0;
for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  // Staggered a minute apart so they enter the queue in a stable order rather
  // than tying on an identical timestamp.
  const createdAt = new Date(Date.now() - (entries.length - i) * 60_000).toISOString();
  const rows = await sql`
    INSERT INTO entries (user_id, client_id, lesson, quote, author, origin, created_at)
    VALUES (${userId}, ${crypto.randomUUID()}, ${e.lesson}, ${e.quote}, ${e.author}, 'web', ${createdAt})
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING client_id
  `;
  if (rows[0]) inserted++;
}

console.log(`Inserted ${inserted} entries.`);
