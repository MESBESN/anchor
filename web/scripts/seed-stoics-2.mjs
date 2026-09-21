// Twenty more Stoic entries, chosen against the same four threads as the first
// batch: self-respect, getting better daily, trust and betrayal, and fear of
// what is coming. No overlap with seed-stoics.mjs. Lessons are written in the
// second person, the way the existing entries are.
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });

const entries = [
  {
    quote: "It is not the man who has too little, but the man who craves more, that is poor.",
    author: "Seneca",
    lesson:
      "Poverty is a feeling before it is a number, and wanting is what installs it. Notice what you already have enough of and the lack quietly stops being true.",
  },
  {
    quote: "He who fears death will never do anything worthy of a living man.",
    author: "Seneca",
    lesson:
      "Every large thing you want asks you to risk something first. Protect yourself perfectly and you will have protected a life that never happened.",
  },
  {
    quote: "How long are you going to wait before you demand the best for yourself?",
    author: "Epictetus",
    lesson:
      "You keep filing the good version of your life under later. Later is not a date. Ask for the best from yourself today, in the small way that is available today.",
  },
  {
    quote: "It is impossible for a man to learn what he thinks he already knows.",
    author: "Epictetus",
    lesson:
      "The certainty feels like competence and it is actually the lid. Stay a beginner on purpose in the areas you most want to be good at.",
  },
  {
    quote: "The soul becomes dyed with the colour of its thoughts.",
    author: "Marcus Aurelius",
    lesson:
      "What you rehearse in private is what you become in public. Watch what you let yourself think about repeatedly — that is the material you are being made of.",
  },
  {
    quote: "Begin at once to live, and count each separate day as a separate life.",
    author: "Seneca",
    lesson:
      "You do not get a life in one delivery. You get today, entire and complete. Live it as if it were the whole thing, because for the purposes of your choices it is.",
  },
  {
    quote: "Man is not worried by real problems so much as by his imagined anxieties about real problems.",
    author: "Epictetus",
    lesson:
      "The problem is usually solvable, the story about the problem usually is not. Separate them, and handle only the one that has an address.",
  },
  {
    quote: "Receive without pride, let go without attachment.",
    author: "Marcus Aurelius",
    lesson:
      "Everything good you hold was lent, not awarded. Hold it warmly and loosely, and losing it will not take your character with it.",
  },
  {
    quote: "If a man knows not to which port he sails, no wind is favourable.",
    author: "Seneca",
    lesson:
      "Effort without a direction just makes you tired in an interesting way. Name the port. Then the hard days at least count towards something.",
  },
  {
    quote: "Do not explain your philosophy. Embody it.",
    author: "Epictetus",
    lesson:
      "Nobody is persuaded by your description of your standards. They are persuaded by watching you keep one when it cost you.",
  },
  {
    quote: "Choose not to be harmed — and you won't feel harmed. Don't feel harmed — and you haven't been.",
    author: "Marcus Aurelius",
    lesson:
      "Insult only lands if you agree to carry it. The other person supplies the words; you supply the wound. You can decline to supply it.",
  },
  {
    quote: "We are more often frightened than hurt; and we suffer more from imagination than from reality.",
    author: "Seneca",
    lesson:
      "Look back at the disasters you braced for. Almost none arrived, and the ones that did, you handled. Trust that record over the forecast.",
  },
  {
    quote: "The impediment to action advances action. What stands in the way becomes the way.",
    author: "Marcus Aurelius",
    lesson:
      "The obstacle is not interrupting the work — on most days it is the work. Stop waiting for the clean run at it and use what is actually in front of you.",
  },
  {
    quote: "Nothing is a better proof of a well ordered mind than a man's ability to stop just where he is and pass some time in his own company.",
    author: "Seneca",
    lesson:
      "If you cannot sit with yourself, every relationship becomes an escape. Practise your own company until it stops being a punishment.",
  },
  {
    quote: "Seek not that the things which happen should happen as you wish; but wish the things which happen to be as they are.",
    author: "Epictetus",
    lesson:
      "You are allowed to prefer an outcome. You are not owed one. Meet what actually arrived first, and then decide what to do about it.",
  },
  {
    quote: "Associate with people who are likely to improve you.",
    author: "Seneca",
    lesson:
      "You will drift towards the average of the rooms you spend time in. Choose the rooms deliberately — it does more for you than discipline does.",
  },
  {
    quote: "No person has the power to have everything they want, but it is in their power not to want what they don't have.",
    author: "Seneca",
    lesson:
      "You have two levers and only one of them ever really moves. Cutting a want costs nothing and buys the same peace as getting it.",
  },
  {
    quote: "Confine yourself to the present.",
    author: "Marcus Aurelius",
    lesson:
      "The past cannot be edited and the future cannot be inhabited. Everything you are actually able to do is inside this hour.",
  },
  {
    quote: "Wealth consists not in having great possessions, but in having few wants.",
    author: "Epictetus",
    lesson:
      "Chasing more is a treadmill with a rising speed. Subtract a want and you have gained exactly as much as earning it would have gained you, permanently.",
  },
  {
    quote: "Whenever you are about to find fault with someone, ask yourself: what fault of mine most nearly resembles the one I am about to criticise?",
    author: "Marcus Aurelius",
    lesson:
      "The thing that irritates you most in someone is usually a rehearsal you know by heart. Check for it in yourself before you spend the judgement.",
  },
];

const userId = Number(process.argv[2]);
if (!Number.isFinite(userId)) {
  console.error("usage: node seed-stoics-2.mjs <userId>");
  process.exit(1);
}

let inserted = 0;
for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  // Staggered a minute apart so they enter the queue in a stable order rather
  // than tying on an identical timestamp. Committed as written: an entry with
  // no committed_at would sit outside the queue, and there is no pile to read
  // it from any more.
  const createdAt = new Date(Date.now() - (entries.length - i) * 60_000).toISOString();
  const rows = await sql`
    INSERT INTO entries (user_id, client_id, lesson, quote, author, origin, committed_at, created_at)
    VALUES (${userId}, ${crypto.randomUUID()}, ${e.lesson}, ${e.quote}, ${e.author}, 'web', ${createdAt}, ${createdAt})
    ON CONFLICT (user_id, client_id) DO NOTHING
    RETURNING client_id
  `;
  if (rows[0]) inserted++;
}

console.log(`Inserted ${inserted} entries.`);
