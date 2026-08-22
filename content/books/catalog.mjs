// The twenty-book curriculum, as data.
//
// Same reasoning as content/ideas: this is content, not configuration, and it
// belongs in the repo where it can be diffed and reviewed rather than behind
// an authoring screen. scripts/seed-books.mjs carries it into the database.
//
// Two fields carry the design decisions and are worth reading before editing:
//
//   mode      "practice" or "interpretive". Practice books end a section with
//             an Act commitment -- when X, I do Y. Interpretive books end with
//             a Notice commitment -- when X, I see it as Y. Forcing a habit
//             out of Camus produces a fake habit, and forcing a reframe out of
//             Drucker wastes a chapter that had a real instruction in it.
//             A section may override its book: Frankl is interpretive through
//             Part One and practical in Part Two, and saying so per section is
//             cheaper than inventing a third book-level mode.
//
//   kind      "section" is a unit of reading and gets a workout. "group" is a
//             part heading -- Essentialism's four parts, Rovelli's three --
//             which organises the list and has nothing to read. Without this
//             a part heading becomes an empty workout nobody can complete.
//
// Pages are edition-dependent and mostly unverified. Null means unknown, and
// nothing in the app may depend on a page number being present.

/** @typedef {{ kind?: "section" | "group", label?: string, title: string, blurb: string, pages?: [number, number], mode?: "practice" | "interpretive" }} Section */

export const BOOKS = [
  {
    number: 1,
    slug: "chatter",
    title: "Chatter",
    subtitle: "The Voice in Our Head and How to Harness It",
    author: "Ethan Kross",
    topic: "Psychology",
    level: "foundation",
    mode: "practice",
    unit: "chapter",
    pages: 288,
    purpose:
      "Understand the inner voice, why it becomes destructive, and how psychological distance, relationships, and surroundings can regulate it.",
    sections: [
      {
        label: "Introduction",
        title: "Introduction",
        blurb:
          "Introduces the inner voice as both a useful mental capacity and a source of distress.",
      },
      {
        label: "1",
        title: "Why We Talk to Ourselves",
        blurb:
          "Explains the functions of inner speech, including planning, self-control, memory, and identity.",
      },
      {
        label: "2",
        title: "When Talking to Ourselves Backfires",
        blurb: "Shows how reflection can become rumination and intensify negative emotion.",
      },
      {
        label: "3",
        title: "Zooming Out",
        blurb:
          "Introduces psychological distancing: viewing a problem from a broader or third-person perspective.",
      },
      {
        label: "4",
        title: "When I Become You",
        blurb: "Examines how changing pronouns and perspective can improve self-guidance.",
      },
      {
        label: "5",
        title: "The Power and Peril of Other People",
        blurb: "Explores how conversations can either reduce distress or reinforce rumination.",
      },
      {
        label: "6",
        title: "Outside In",
        blurb: "Shows how physical environments, rituals, and symbols influence the inner voice.",
      },
      {
        label: "7",
        title: "Mind Magic",
        blurb:
          "Brings the different tools together and explains why small interventions can regulate thought.",
      },
      {
        label: "Conclusion",
        title: "Conclusion",
        blurb: "Reframes the inner voice as something to manage rather than silence.",
      },
      {
        label: "Tools",
        title: "The Tools",
        blurb: "Summarizes practical techniques for managing chatter.",
      },
    ],
  },

  {
    number: 2,
    slug: "mans-search-for-meaning",
    title: "Man's Search for Meaning",
    author: "Viktor E. Frankl",
    topic: "Psychology",
    level: "intermediate",
    // Interpretive by default: Part One is testimony, not instruction. Part
    // Two is a working method and says so for itself below.
    mode: "interpretive",
    unit: "section",
    pages: 184,
    sections: [
      {
        label: "Preface",
        title: "Preface by Gordon W. Allport",
        blurb:
          "Introduces Frankl and the psychological significance of his experience and ideas.",
        pages: [9, 14],
      },
      {
        label: "Preface 1984",
        title: "Preface to the 1984 Edition",
        blurb: "Frankl reflects on the book's reception and the human need for meaning.",
        pages: [15, 18],
      },
      // 98 pages is not one sitting. Split into four units so the workout
      // stays a workout; the model needs nothing new to allow it.
      {
        label: "Part One (1 of 4)",
        title: "Experiences in a Concentration Camp — Arrival",
        blurb: "Describes the first phase: shock, arrival, and the delusion of reprieve.",
        pages: [19, 43],
      },
      {
        label: "Part One (2 of 4)",
        title: "Experiences in a Concentration Camp — Apathy",
        blurb: "Describes the second phase: apathy, the blunting of emotion, and daily survival.",
        pages: [44, 68],
      },
      {
        label: "Part One (3 of 4)",
        title: "Experiences in a Concentration Camp — Inner Life",
        blurb:
          "Examines what survived inwardly: love, humour, art, and the last of the human freedoms.",
        pages: [69, 93],
      },
      {
        label: "Part One (4 of 4)",
        title: "Experiences in a Concentration Camp — After Liberation",
        blurb: "Describes the third phase: release, and the psychology of the liberated prisoner.",
        pages: [94, 116],
      },
      {
        label: "Part Two",
        title: "Logotherapy in a Nutshell",
        blurb:
          "Explains meaning-centered psychotherapy, existential frustration, responsibility, and purpose.",
        pages: [117, 158],
        mode: "practice",
      },
      {
        label: "Postscript",
        title: "The Case for a Tragic Optimism",
        blurb: "Argues that meaning remains possible despite pain, guilt, and death.",
        pages: [159, 180],
      },
    ],
  },

  {
    number: 3,
    slug: "civilization-and-its-discontents",
    title: "Civilization and Its Discontents",
    author: "Sigmund Freud",
    topic: "Psychology",
    level: "advanced",
    mode: "interpretive",
    unit: "section",
    pages: 160,
    note: "This work has eight numbered sections even when an edition omits a printed contents page.",
    sections: [
      {
        label: "I",
        title: "The Oceanic Feeling",
        blurb:
          "Begins with the oceanic feeling and asks whether religious feeling originates in a sense of boundlessness.",
      },
      {
        label: "II",
        title: "Religion and Helplessness",
        blurb:
          "Examines religion as a response to helplessness, suffering, and the desire for protection.",
      },
      {
        label: "III",
        title: "The Dissatisfactions of Civilization",
        blurb:
          "Asks why civilization makes people dissatisfied despite providing security and achievement.",
      },
      {
        label: "IV",
        title: "Love, Family, and Social Bonds",
        blurb: "Explains how civilization organizes sexuality, family, love, and social bonds.",
      },
      {
        label: "V",
        title: "Aggression and the Neighbour",
        blurb: "Confronts human aggression and the difficulty of loving one's neighbour.",
      },
      {
        label: "VI",
        title: "Eros and Destruction",
        blurb:
          "Introduces the conflict between Eros, which binds life together, and destructive drives.",
      },
      {
        label: "VII",
        title: "The Superego and Guilt",
        blurb: "Explains how external authority becomes the superego and produces guilt.",
      },
      {
        label: "VIII",
        title: "The Unresolved Conflict",
        blurb:
          "Concludes that civilization's growth intensifies guilt and leaves the conflict between love and aggression unresolved.",
      },
    ],
  },

  {
    number: 4,
    slug: "the-problems-of-philosophy",
    title: "The Problems of Philosophy",
    author: "Bertrand Russell",
    topic: "Philosophy",
    level: "foundation",
    mode: "interpretive",
    unit: "chapter",
    pages: 166,
    sections: [
      {
        label: "1",
        title: "Appearance and Reality",
        blurb:
          "Distinguishes immediate appearances from the objects we believe exist behind them.",
      },
      {
        label: "2",
        title: "The Existence of Matter",
        blurb: "Asks whether physical objects exist independently of perception.",
      },
      {
        label: "3",
        title: "The Nature of Matter",
        blurb:
          "Examines what physics and philosophy can say about matter beyond sensory experience.",
      },
      {
        label: "4",
        title: "Idealism",
        blurb: "Evaluates the claim that reality is fundamentally mental or dependent on minds.",
      },
      {
        label: "5",
        title: "Knowledge by Acquaintance and Knowledge by Description",
        blurb: "Separates direct awareness from knowledge of things through descriptions.",
      },
      {
        label: "6",
        title: "On Induction",
        blurb: "Investigates why we expect observed patterns to continue in unobserved cases.",
      },
      {
        label: "7",
        title: "On Our Knowledge of General Principles",
        blurb: "Considers how logical and general principles can be known.",
      },
      {
        label: "8",
        title: "How A Priori Knowledge Is Possible",
        blurb:
          "Discusses knowledge that does not depend entirely on particular experiences.",
      },
      {
        label: "9",
        title: "The World of Universals",
        blurb:
          "Introduces abstract properties and relations such as whiteness, justice, and similarity.",
      },
      {
        label: "10",
        title: "On Our Knowledge of Universals",
        blurb: "Explains how minds encounter and understand universals.",
      },
      {
        label: "11",
        title: "On Intuitive Knowledge",
        blurb: "Examines self-evident beliefs and their role in supporting other knowledge.",
      },
      {
        label: "12",
        title: "Truth and Falsehood",
        blurb: "Presents an account of what makes beliefs true or false.",
      },
      {
        label: "13",
        title: "Knowledge, Error, and Probable Opinion",
        blurb: "Distinguishes knowledge from error and reasonable but uncertain belief.",
      },
      {
        label: "14",
        title: "The Limits of Philosophical Knowledge",
        blurb: "Rejects overly ambitious metaphysical systems and clarifies philosophy's limits.",
      },
      {
        label: "15",
        title: "The Value of Philosophy",
        blurb:
          "Defends philosophy as a way to enlarge thought and loosen unexamined certainty.",
        // The one chapter here that asks something of you rather than about you.
        mode: "practice",
      },
    ],
  },

  {
    number: 5,
    slug: "meditations",
    title: "Meditations",
    author: "Marcus Aurelius",
    translator: "Gregory Hays",
    topic: "Philosophy",
    level: "intermediate",
    mode: "interpretive",
    unit: "book",
    pages: 256,
    note: "Private reflections rather than a continuous argument. Themes recur across all twelve books.",
    sections: [
      {
        label: "I",
        title: "Debts and Lessons",
        blurb: "Gratitude for teachers, relatives, and models of character.",
      },
      {
        label: "II",
        title: "Book II",
        blurb: "Preparing for difficult people; mortality, duty, and control of judgment.",
      },
      {
        label: "III",
        title: "Book III",
        blurb: "Using limited time well and maintaining an orderly mind.",
      },
      {
        label: "IV",
        title: "Book IV",
        blurb: "Inner refuge, change, impermanence, and agreement with nature.",
      },
      {
        label: "V",
        title: "Book V",
        blurb: "Overcoming reluctance, rising to one's work, and serving the human community.",
      },
      {
        label: "VI",
        title: "Book VI",
        blurb: "Rational order, cooperation, simplicity, and acceptance of events.",
      },
      {
        label: "VII",
        title: "Book VII",
        blurb: "Short reminders about virtue, perception, pain, reputation, and resilience.",
      },
      {
        label: "VIII",
        title: "Book VIII",
        blurb: "Self-correction, attention to duty, and freedom from external approval.",
      },
      {
        label: "IX",
        title: "Book IX",
        blurb: "Justice, social responsibility, wrongdoing, and the unity of rational beings.",
      },
      {
        label: "X",
        title: "Book X",
        blurb: "Becoming the person nature requires and examining the quality of one's thoughts.",
      },
      {
        label: "XI",
        title: "Book XI",
        blurb: "The rational soul, truthfulness, relationships, and disciplined response.",
      },
      {
        label: "XII",
        title: "Book XII",
        blurb: "Urgency, mortality, clear judgment, and completing life without complaint.",
      },
    ],
  },

  {
    number: 6,
    slug: "the-myth-of-sisyphus",
    title: "The Myth of Sisyphus",
    author: "Albert Camus",
    topic: "Philosophy",
    level: "advanced",
    mode: "interpretive",
    unit: "section",
    pages: 160,
    note: "The curriculum's core text is The Myth of Sisyphus and its Kafka appendix, not the additional essays some editions print after it.",
    sections: [
      { kind: "group", label: "", title: "An Absurd Reasoning", blurb: "" },
      {
        label: "1",
        title: "Absurdity and Suicide",
        blurb:
          "Establishes suicide as the urgent philosophical question and asks whether life is worth living.",
      },
      {
        label: "2",
        title: "Absurd Walls",
        blurb:
          "Describes experiences that expose the gap between the human need for meaning and an indifferent world.",
      },
      {
        label: "3",
        title: "Philosophical Suicide",
        blurb:
          "Criticizes thinkers who recognize absurdity but escape it through faith or metaphysical hope.",
      },
      {
        label: "4",
        title: "Absurd Freedom",
        blurb: "Develops revolt, freedom, and intensity of living as responses to absurdity.",
      },
      { kind: "group", label: "", title: "The Absurd Man", blurb: "" },
      {
        label: "5",
        title: "Don Juanism",
        blurb: "Uses Don Juan to illustrate multiplicity of experience without appeal to eternity.",
      },
      {
        label: "6",
        title: "Drama",
        blurb: "Examines the actor as someone who lives many compressed lives.",
      },
      {
        label: "7",
        title: "Conquest",
        blurb: "Presents action and struggle without belief in ultimate victory.",
      },
      { kind: "group", label: "", title: "Absurd Creation", blurb: "" },
      {
        label: "8",
        title: "Philosophy and Fiction",
        blurb: "Considers artistic creation as sustained engagement with the absurd.",
      },
      {
        label: "9",
        title: "Kirilov",
        blurb:
          "Studies Dostoevsky's character and the relationship between freedom, suicide, and divinity.",
      },
      {
        label: "10",
        title: "Ephemeral Creation",
        blurb: "Argues for creating without demanding permanence or final explanation.",
      },
      {
        label: "11",
        title: "The Myth of Sisyphus",
        blurb: "Interprets Sisyphus as a figure of lucid, defiant acceptance.",
      },
      {
        label: "Appendix",
        title: "Hope and the Absurd in the Work of Franz Kafka",
        blurb: "Examines whether Kafka remains faithful to absurdity or reintroduces hope.",
      },
    ],
  },

  {
    number: 7,
    slug: "the-psychology-of-money",
    title: "The Psychology of Money",
    author: "Morgan Housel",
    topic: "Money",
    level: "foundation",
    mode: "practice",
    unit: "chapter",
    pages: 256,
    sections: [
      {
        label: "Intro",
        title: "The Greatest Show on Earth",
        blurb: "Introduces money as a behavioral subject shaped by personal experience.",
      },
      {
        label: "1",
        title: "No One's Crazy",
        blurb:
          "Explains why people develop different financial beliefs from different life experiences.",
      },
      {
        label: "2",
        title: "Luck & Risk",
        blurb:
          "Shows how outcomes reflect both personal decisions and forces outside personal control.",
      },
      {
        label: "3",
        title: "Never Enough",
        blurb: "Warns that endless comparison and ambition can destroy existing success.",
      },
      {
        label: "4",
        title: "Confounding Compounding",
        blurb:
          "Demonstrates how long periods, not only high returns, create extraordinary growth.",
      },
      {
        label: "5",
        title: "Getting Wealthy vs. Staying Wealthy",
        blurb: "Separates acquiring money from preserving it through humility and survival.",
      },
      {
        label: "6",
        title: "Tails, You Win",
        blurb: "Explains how a few exceptional outcomes drive many portfolios and careers.",
      },
      {
        label: "7",
        title: "Freedom",
        blurb: "Presents control over one's time as money's greatest benefit.",
      },
      {
        label: "8",
        title: "Man in the Car Paradox",
        blurb: "Shows that status purchases rarely produce the admiration buyers expect.",
      },
      {
        label: "9",
        title: "Wealth Is What You Don't See",
        blurb: "Distinguishes visible spending from invisible accumulated assets.",
      },
      {
        label: "10",
        title: "Save Money",
        blurb: "Defends saving as flexibility rather than saving only for a named purchase.",
      },
      {
        label: "11",
        title: "Reasonable > Rational",
        blurb:
          "Argues that workable financial behavior matters more than theoretical perfection.",
      },
      {
        label: "12",
        title: "Surprise!",
        blurb: "Warns against treating an unprecedented future as a repetition of the past.",
      },
      {
        label: "13",
        title: "Room for Error",
        blurb: "Encourages safety margins that allow plans to survive uncertainty.",
      },
      {
        label: "14",
        title: "You'll Change",
        blurb: "Explains why long-term plans must allow for changes in identity and desire.",
      },
      {
        label: "15",
        title: "Nothing's Free",
        blurb: "Reframes volatility and uncertainty as prices paid for potential returns.",
      },
      {
        label: "16",
        title: "You & Me",
        blurb:
          "Shows that people with different goals and time horizons play different financial games.",
      },
      {
        label: "17",
        title: "The Seduction of Pessimism",
        blurb: "Explains why bad news is often more persuasive than gradual progress.",
      },
      {
        label: "18",
        title: "When You'll Believe Anything",
        blurb: "Examines how uncertainty encourages appealing financial stories.",
      },
      {
        label: "19",
        title: "All Together Now",
        blurb: "Condenses the book's lessons into a practical philosophy.",
      },
      {
        label: "20",
        title: "Confessions",
        blurb:
          "Presents the author's own financial choices without claiming they suit everyone.",
      },
    ],
  },

  {
    number: 8,
    slug: "zero-to-one",
    title: "Zero to One",
    subtitle: "Notes on Startups, or How to Build the Future",
    author: "Peter Thiel and Blake Masters",
    topic: "Business",
    level: "intermediate",
    mode: "practice",
    unit: "chapter",
    pages: 224,
    sections: [
      {
        label: "1",
        title: "The Challenge of the Future",
        blurb: "Distinguishes creating something new from copying what already works.",
      },
      {
        label: "2",
        title: "Party Like It's 1999",
        blurb: "Extracts lessons from the dot-com boom and crash.",
      },
      {
        label: "3",
        title: "All Happy Companies Are Different",
        blurb:
          "Argues that durable businesses create differentiated value rather than compete identically.",
      },
      {
        label: "4",
        title: "The Ideology of Competition",
        blurb: "Challenges the assumption that competition is always healthy or desirable.",
      },
      {
        label: "5",
        title: "Last Mover Advantage",
        blurb: "Explains why long-term defensibility matters more than being first.",
      },
      {
        label: "6",
        title: "You Are Not a Lottery Ticket",
        blurb: "Contrasts definite planning with passive belief in luck.",
      },
      {
        label: "7",
        title: "Follow the Money",
        blurb: "Applies power-law thinking to investments, products, and priorities.",
      },
      {
        label: "8",
        title: "Secrets",
        blurb: "Argues that important undiscovered truths still exist.",
      },
      {
        label: "9",
        title: "Foundations",
        blurb: "Examines cofounders, ownership, control, and early organizational design.",
      },
      {
        label: "10",
        title: "The Mechanics of Mafia",
        blurb: "Describes how mission and cohesion create strong startup teams.",
      },
      {
        label: "11",
        title: "If You Build It, Will They Come?",
        blurb: "Treats sales and distribution as essential rather than secondary.",
      },
      {
        label: "12",
        title: "Man and Machine",
        blurb:
          "Presents technology as complementing human capability rather than simply replacing it.",
      },
      {
        label: "13",
        title: "Seeing Green",
        blurb: "Studies failures and lessons in clean-technology companies.",
      },
      {
        label: "14",
        title: "The Founder's Paradox",
        blurb:
          "Examines unusual founder personalities and the risks of concentrated leadership.",
      },
    ],
  },

  {
    number: 9,
    slug: "the-effective-executive",
    title: "The Effective Executive",
    author: "Peter F. Drucker",
    topic: "Career",
    level: "intermediate",
    mode: "practice",
    unit: "chapter",
    pages: 240,
    sections: [
      {
        label: "Intro",
        title: "What Makes an Effective Executive?",
        blurb: "Introduces effectiveness as a set of practices rather than a personality type.",
      },
      {
        label: "1",
        title: "Effectiveness Can Be Learned",
        blurb:
          "Argues that knowledge workers can systematically learn to produce useful results.",
      },
      {
        label: "2",
        title: "Know Thy Time",
        blurb: "Teaches recording, managing, and consolidating time.",
      },
      {
        label: "3",
        title: "What Can I Contribute?",
        blurb: "Shifts attention from personal activity to valuable contribution.",
      },
      {
        label: "4",
        title: "Making Strength Productive",
        blurb: "Advocates building on strengths rather than centering work on weaknesses.",
      },
      {
        label: "5",
        title: "First Things First",
        blurb: "Explains concentration, priorities, and deliberate abandonment.",
      },
      {
        label: "6",
        title: "The Elements of Decision-Making",
        blurb: "Defines the components of sound executive decisions.",
      },
      {
        label: "7",
        title: "Effective Decisions",
        blurb: "Examines disagreement, alternatives, implementation, and action.",
      },
      {
        label: "Conclusion",
        title: "Effectiveness Must Be Learned",
        blurb: "Reasserts effectiveness as disciplined practice.",
      },
    ],
  },

  {
    number: 10,
    slug: "siddhartha",
    title: "Siddhartha",
    author: "Hermann Hesse",
    topic: "Literature",
    level: "foundation",
    mode: "interpretive",
    unit: "chapter",
    pages: 152,
    sections: [
      {
        label: "1",
        title: "The Son of the Brahman",
        blurb:
          "Introduces Siddhartha's spiritual dissatisfaction despite privilege and learning.",
      },
      {
        label: "2",
        title: "With the Samanas",
        blurb: "Follows his attempt to overcome the self through asceticism.",
      },
      {
        label: "3",
        title: "Gotama",
        blurb:
          "Presents his encounter with the Buddha and decision to seek truth through direct experience.",
      },
      {
        label: "4",
        title: "Awakening",
        blurb: "Marks his separation from teachers and discovery of the individual self.",
      },
      {
        label: "5",
        title: "Kamala",
        blurb: "Introduces sensual love and entry into worldly life.",
      },
      {
        label: "6",
        title: "Amongst the People",
        blurb: "Shows Siddhartha learning commerce, pleasure, and social ambition.",
      },
      {
        label: "7",
        title: "Samsara",
        blurb: "Portrays the emptiness and repetition of his worldly existence.",
      },
      {
        label: "8",
        title: "By the River",
        blurb: "Begins his renewal through despair, rest, and attentive listening.",
      },
      {
        label: "9",
        title: "The Ferryman",
        blurb: "Develops the river as teacher and symbol of unity and time.",
      },
      {
        label: "10",
        title: "The Son",
        blurb: "Tests Siddhartha through attachment, parenthood, and loss.",
      },
      {
        label: "11",
        title: "Om",
        blurb: "Brings suffering, compassion, and the unity of existence together.",
      },
      {
        label: "12",
        title: "Govinda",
        blurb:
          "Concludes with a final encounter in which wisdom is communicated beyond doctrine.",
      },
    ],
  },

  {
    number: 11,
    slug: "the-remains-of-the-day",
    title: "The Remains of the Day",
    author: "Kazuo Ishiguro",
    topic: "Literature",
    level: "intermediate",
    mode: "interpretive",
    unit: "section",
    pages: 256,
    sections: [
      {
        label: "Prologue",
        title: "July 1956 — Darlington Hall",
        blurb:
          "Stevens plans his journey and establishes his ideals of service, dignity, and professionalism.",
      },
      {
        label: "Day One",
        title: "Evening — Salisbury",
        blurb:
          "His journey prompts reflections on greatness, landscape, and the role of the butler.",
      },
      {
        label: "Day Two",
        title: "Morning — Salisbury",
        blurb: "Develops his theory of dignity and recalls his father's professional example.",
      },
      {
        label: "Day Two",
        title: "Afternoon — Mortimer's Pond, Dorset",
        blurb: "Revisits Lord Darlington's political gatherings and Stevens's loyalty.",
      },
      {
        label: "Day Three",
        title: "Morning — Taunton, Somerset",
        blurb: "Deepens the tension between professional duty and private emotion.",
      },
      {
        label: "Day Three",
        title: "Evening — Moscombe, near Tavistock, Devon",
        blurb:
          "Encounters ordinary people and confronts questions about dignity and political responsibility.",
      },
      {
        label: "Day Four",
        title: "Afternoon — Little Compton, Cornwall",
        blurb: "Meets Miss Kenton and faces the emotional meaning of their shared past.",
      },
      {
        label: "Day Six",
        title: "Evening — Weymouth",
        blurb: "Reconsiders his service, regret, and the possibility of living differently.",
      },
    ],
  },

  {
    number: 12,
    slug: "the-death-of-ivan-ilyich",
    title: "The Death of Ivan Ilyich",
    author: "Leo Tolstoy",
    topic: "Literature",
    level: "advanced",
    mode: "interpretive",
    unit: "chapter",
    pages: 64,
    note: "Use the standalone Pevear–Volokhonsky edition, not a multi-story collection.",
    sections: [
      {
        label: "1",
        title: "Chapter 1",
        blurb:
          "Ivan's colleagues learn of his death and react through career calculations and social convention.",
      },
      {
        label: "2",
        title: "Chapter 2",
        blurb: "Reconstructs Ivan's outwardly proper, ambitious, and emotionally shallow life.",
      },
      {
        label: "3",
        title: "Chapter 3",
        blurb: "Shows career success, domestic strain, and the creation of a respectable household.",
      },
      {
        label: "4",
        title: "Chapter 4",
        blurb: "A minor injury develops into illness and increasing fear.",
      },
      {
        label: "5",
        title: "Chapter 5",
        blurb: "Medical uncertainty and bodily decline dominate Ivan's attention.",
      },
      {
        label: "6",
        title: "Chapter 6",
        blurb: "He recognizes that death may be approaching and feels isolated from others.",
      },
      {
        label: "7",
        title: "Chapter 7",
        blurb: "Gerasim's honest care contrasts with the family's denial and artificiality.",
      },
      {
        label: "8",
        title: "Chapter 8",
        blurb: "Physical pain and social performance intensify.",
      },
      {
        label: "9",
        title: "Chapter 9",
        blurb: "Ivan begins an inward confrontation with his suffering.",
      },
      {
        label: "10",
        title: "Chapter 10",
        blurb: "Time contracts as pain, loneliness, and fear consume him.",
      },
      {
        label: "11",
        title: "Chapter 11",
        blurb: "He questions whether his supposedly correct life was actually wrong.",
      },
      {
        label: "12",
        title: "Chapter 12",
        blurb: "Compassion and acceptance transform his experience of death.",
      },
    ],
  },

  {
    number: 13,
    slug: "all-about-love",
    title: "All About Love",
    subtitle: "New Visions",
    author: "bell hooks",
    topic: "Relationships",
    level: "intermediate",
    mode: "practice",
    unit: "chapter",
    pages: 240,
    sections: [
      {
        label: "Intro",
        title: "Grace — Touched by Love",
        blurb:
          "Introduces the need for a clearer and more serious understanding of love.",
      },
      {
        label: "1",
        title: "Clarity: Give Love Words",
        blurb: "Defines love and separates it from affection, desire, dependency, and abuse.",
        pages: [1, 14],
      },
      {
        label: "2",
        title: "Justice: Childhood Love Lessons",
        blurb: "Examines how childhood experiences shape later ideas about love.",
        pages: [15, 30],
      },
      {
        label: "3",
        title: "Honesty: Be True to Love",
        blurb: "Connects truthfulness and open communication with genuine love.",
        pages: [31, 50],
      },
      {
        label: "4",
        title: "Commitment: Let Love Be Love in Me",
        blurb: "Treats love as an intentional practice and sustained decision.",
        pages: [51, 68],
      },
      {
        label: "5",
        title: "Spirituality: Divine Love",
        blurb: "Explores spiritual dimensions of loving life.",
        pages: [69, 84],
      },
      {
        label: "6",
        title: "Values: Living by a Love Ethic",
        blurb: "Proposes love as a basis for ethical personal and social choices.",
        pages: [85, 102],
      },
      {
        label: "7",
        title: "Greed: Simply Love",
        blurb: "Examines how consumerism and greed undermine love.",
        pages: [103, 126],
      },
      {
        label: "8",
        title: "Community: Loving Communion",
        blurb: "Explains the roles of friendship, community, and belonging.",
        pages: [127, 144],
      },
      {
        label: "9",
        title: "Mutuality: The Heart of Love",
        blurb: "Discusses reciprocity, respect, and shared emotional responsibility.",
        pages: [145, 166],
      },
      {
        label: "10",
        title: "Romance: Sweet Love",
        blurb: "Challenges cultural fantasies surrounding romantic love.",
        pages: [167, 188],
      },
      {
        label: "11",
        title: "Loss: Loving into Life and Death",
        blurb: "Considers grief, death, and love's response to loss.",
        pages: [189, 206],
      },
      {
        label: "12",
        title: "Healing: Redemptive Love",
        blurb: "Explores love's capacity to support recovery and transformation.",
        pages: [207, 222],
      },
      {
        label: "13",
        title: "Destiny: When Angels Speak of Love",
        blurb: "Concludes with hope, spiritual connection, and choosing love.",
        pages: [223, 240],
      },
    ],
  },

  {
    number: 14,
    slug: "nonviolent-communication",
    title: "Nonviolent Communication",
    subtitle: "A Language of Life",
    author: "Marshall B. Rosenberg",
    topic: "Communication",
    level: "intermediate",
    mode: "practice",
    unit: "chapter",
    pages: 264,
    // Deliberately shipped with no sections. The contents supplied were for
    // "The Nonviolent Communication Book of Quotes", a different book, and
    // seeding a structure that does not match the edition in hand would put
    // wrong chapter titles in front of the reader for the whole book. The
    // shelf shows it as awaiting its contents; every other book works.
    pendingContents:
      "The contents for this edition are still to be verified. Expected core concepts: observations without evaluations; identifying and expressing feelings; recognizing needs beneath feelings; making clear requests rather than demands; receiving others empathically; applying NVC to anger, conflict, appreciation, and self-talk.",
    sections: [],
  },

  {
    number: 15,
    slug: "essentialism",
    title: "Essentialism",
    subtitle: "The Disciplined Pursuit of Less",
    author: "Greg McKeown",
    topic: "Discipline",
    level: "foundation",
    mode: "practice",
    unit: "chapter",
    pages: 272,
    sections: [
      {
        label: "1",
        title: "The Essentialist",
        blurb: "Contrasts disciplined focus with the scattered nonessentialist approach.",
      },
      { kind: "group", label: "Part I", title: "Essence", blurb: "Establishes the mindset behind choosing what matters most." },
      {
        label: "2",
        title: "Choose: The Invincible Power of Choice",
        blurb: "Reclaims deliberate choice from learned helplessness and social pressure.",
      },
      {
        label: "3",
        title: "Discern: The Unimportance of Practically Everything",
        blurb: "Argues that a small number of things produce disproportionate value.",
      },
      {
        label: "4",
        title: "Trade-Off: Which Problem Do I Want?",
        blurb: "Treats trade-offs as unavoidable choices rather than obstacles to avoid.",
      },
      { kind: "group", label: "Part II", title: "Explore", blurb: "Develops methods for identifying the vital few." },
      {
        label: "5",
        title: "Escape: The Perks of Being Unavailable",
        blurb: "Defends protected space for thought and exploration.",
      },
      {
        label: "6",
        title: "Look: See What Really Matters",
        blurb: "Teaches finding the signal within excessive information.",
      },
      {
        label: "7",
        title: "Play: Embrace the Wisdom of Your Inner Child",
        blurb: "Presents play as a source of exploration, adaptability, and insight.",
      },
      {
        label: "8",
        title: "Sleep: Protect the Asset",
        blurb: "Frames sleep as protection of the decision-making self.",
      },
      {
        label: "9",
        title: "Select: The Power of Extreme Criteria",
        blurb:
          "Uses demanding criteria to distinguish strong opportunities from merely good ones.",
      },
      { kind: "group", label: "Part III", title: "Eliminate", blurb: "Shows how to remove nonessential commitments." },
      {
        label: "10",
        title: "Clarify: One Decision That Makes a Thousand",
        blurb: "Uses clear purpose to simplify repeated decisions.",
      },
      {
        label: "11",
        title: "Dare: The Power of a Graceful No",
        blurb: "Develops ways to refuse requests without unnecessary hostility.",
      },
      {
        label: "12",
        title: "Uncommit: Win Big by Cutting Your Losses",
        blurb: "Challenges sunk-cost thinking and attachment to past commitments.",
      },
      {
        label: "13",
        title: "Edit: The Invisible Art",
        blurb: "Applies subtraction and editing to life and work.",
      },
      {
        label: "14",
        title: "Limit: The Freedom of Setting Boundaries",
        blurb: "Shows how boundaries protect priorities.",
      },
      { kind: "group", label: "Part IV", title: "Execute", blurb: "Makes essential work easier to perform consistently." },
      {
        label: "15",
        title: "Buffer: The Unfair Advantage",
        blurb: "Uses preparation and margins to absorb uncertainty.",
      },
      {
        label: "16",
        title: "Subtract: Bring Forth More by Removing Obstacles",
        blurb: "Improves systems by removing their largest constraints.",
      },
      {
        label: "17",
        title: "Progress: The Power of Small Wins",
        blurb: "Uses visible progress to strengthen motivation.",
      },
      {
        label: "18",
        title: "Flow: The Genius of Routine",
        blurb: "Builds routines that make desired behavior less effortful.",
      },
      {
        label: "19",
        title: "Focus: What's Important Now?",
        blurb: "Directs attention to the present priority.",
      },
      {
        label: "20",
        title: "Be: The Essentialist Life",
        blurb: "Integrates essentialism as an identity and way of living.",
      },
    ],
  },

  {
    number: 16,
    slug: "four-thousand-weeks",
    title: "Four Thousand Weeks",
    subtitle: "Time Management for Mortals",
    author: "Oliver Burkeman",
    topic: "Productivity",
    level: "intermediate",
    mode: "practice",
    unit: "chapter",
    pages: 288,
    sections: [
      {
        label: "Intro",
        title: "In the Long Run, We're All Dead",
        blurb:
          "Introduces human finitude and the failure of conventional time management.",
        pages: [3, 16],
      },
      {
        label: "1",
        title: "The Limit-Embracing Life",
        blurb: "Argues that accepting limits produces a more meaningful life.",
        pages: [17, 36],
      },
      {
        label: "2",
        title: "The Efficiency Trap",
        blurb: "Explains why greater efficiency often creates more work.",
        pages: [37, 56],
      },
      {
        label: "3",
        title: "Facing Finitude",
        blurb: "Examines mortality and unavoidable choices.",
        pages: [57, 70],
      },
      {
        label: "4",
        title: "Becoming a Better Procrastinator",
        blurb: "Shows why people must deliberately neglect less important possibilities.",
        pages: [71, 88],
      },
      {
        label: "5",
        title: "The Watermelon Problem",
        blurb: "Examines distraction and the attention economy.",
        pages: [89, 100],
      },
      {
        label: "6",
        title: "The Intimate Interrupter",
        blurb: "Explains why distraction also comes from within.",
        pages: [101, 112],
      },
      {
        label: "7",
        title: "We Never Really Have Time",
        blurb: "Challenges the idea that time is something people possess.",
        pages: [113, 124],
      },
      {
        label: "8",
        title: "You Are Here",
        blurb: "Encourages living for present experience rather than only future payoff.",
        pages: [125, 140],
      },
      {
        label: "9",
        title: "Rediscovering Rest",
        blurb: "Defends rest and leisure that do not need to be productive.",
        pages: [141, 160],
      },
      {
        label: "10",
        title: "The Impatience Spiral",
        blurb: "Shows how modern speed increases rather than satisfies impatience.",
        pages: [161, 172],
      },
      {
        label: "11",
        title: "Staying on the Bus",
        blurb: "Argues for patience, persistence, and remaining with difficult work.",
        pages: [173, 184],
      },
      {
        label: "12",
        title: "The Loneliness of the Digital Nomad",
        blurb: "Explains why meaningful time often must be synchronized with others.",
        pages: [185, 202],
      },
      {
        label: "13",
        title: "Cosmic Insignificance Therapy",
        blurb: "Uses human smallness to reduce anxiety about personal importance.",
        pages: [203, 214],
      },
      {
        label: "14",
        title: "The Human Disease",
        blurb: "Concludes that limitation is part of being human, not a defect.",
        pages: [215, 228],
      },
      {
        label: "Afterword",
        title: "Beyond Hope",
        blurb: "Encourages action without demanding certainty about outcomes.",
        pages: [229, 234],
      },
      {
        label: "Appendix",
        title: "Ten Tools for Embracing Your Finitude",
        blurb: "Provides practical applications of the book's ideas.",
        pages: [235, 246],
      },
    ],
  },

  {
    number: 17,
    slug: "the-order-of-time",
    title: "The Order of Time",
    author: "Carlo Rovelli",
    topic: "Science",
    level: "advanced",
    mode: "interpretive",
    unit: "chapter",
    pages: 256,
    sections: [
      {
        label: "Preface",
        title: "Perhaps Time Is the Greatest Mystery",
        blurb:
          "Introduces time as familiar in experience but elusive in fundamental physics.",
      },
      { kind: "group", label: "Part I", title: "The Crumbling of Time", blurb: "Dismantles common assumptions about universal time." },
      {
        label: "1",
        title: "Loss of Unity",
        blurb: "Explains why time passes at different rates in different conditions.",
      },
      {
        label: "2",
        title: "Loss of Direction",
        blurb: "Connects time's apparent direction with heat and entropy.",
      },
      {
        label: "3",
        title: "The End of the Present",
        blurb: "Shows that a universal cosmic now does not exist.",
      },
      {
        label: "4",
        title: "Loss of Independence",
        blurb: "Explains that time is intertwined with gravity and the physical world.",
      },
      {
        label: "5",
        title: "Quanta of Time",
        blurb: "Introduces granular, indeterminate time in quantum gravity.",
      },
      { kind: "group", label: "Part II", title: "The World Without Time", blurb: "Describes physical reality without treating time as a fundamental background." },
      {
        label: "6",
        title: "The World Is Made of Events, Not Things",
        blurb: "Replaces permanent substances with changing events and processes.",
      },
      {
        label: "7",
        title: "The Inadequacy of Grammar",
        blurb: "Shows how ordinary language can misrepresent physical reality.",
      },
      {
        label: "8",
        title: "Dynamics as Relation",
        blurb:
          "Presents change through relations between variables rather than an external clock.",
      },
      { kind: "group", label: "Part III", title: "The Sources of Time", blurb: "Reconstructs experienced time from perspective, entropy, memory, and identity." },
      {
        label: "9",
        title: "Time Is Ignorance",
        blurb:
          "Connects the direction of time with incomplete knowledge and coarse descriptions.",
      },
      {
        label: "10",
        title: "Perspective",
        blurb: "Explains how temporal features emerge from a situated point of view.",
      },
      {
        label: "11",
        title: "What Emerges from a Particularity",
        blurb: "Develops emergence from the interaction between a system and its perspective.",
      },
      {
        label: "12",
        title: "The Scent of the Madeleine",
        blurb: "Relates memory and experience to the felt passage of time.",
      },
      {
        label: "13",
        title: "The Source of Time",
        blurb: "Brings physics and human temporality together.",
      },
      {
        label: "Closing",
        title: "The Sister of Sleep",
        blurb: "Closes with mortality and the human meaning of time.",
      },
    ],
  },

  {
    number: 18,
    slug: "hello-world",
    title: "Hello World",
    subtitle: "Being Human in the Age of Algorithms",
    author: "Hannah Fry",
    topic: "Technology",
    level: "intermediate",
    // Straddles: each chapter ends in a judgment you can carry into how you
    // treat a real system, so practice, but the recall matters more than usual.
    mode: "practice",
    unit: "chapter",
    pages: 256,
    sections: [
      {
        label: "Note",
        title: "A Note on the Title",
        blurb: "Explains the programming reference and frames the book's approach.",
      },
      {
        label: "Intro",
        title: "Introduction",
        blurb:
          "Introduces algorithms as systems that distribute human and machine judgment.",
      },
      {
        label: "1",
        title: "Power",
        blurb:
          "Examines what algorithms are and how authority is divided between people and systems.",
      },
      {
        label: "2",
        title: "Data",
        blurb: "Explains how data is collected, interpreted, and used to predict behavior.",
      },
      {
        label: "3",
        title: "Justice",
        blurb: "Studies algorithmic risk assessment, bias, and legal decision-making.",
      },
      {
        label: "4",
        title: "Medicine",
        blurb:
          "Examines diagnosis, prediction, and the strengths and limits of medical algorithms.",
      },
      {
        label: "5",
        title: "Cars",
        blurb: "Explores autonomous vehicles, safety, responsibility, and moral choices.",
      },
      {
        label: "6",
        title: "Crime",
        blurb: "Evaluates predictive policing, surveillance, and identification systems.",
      },
      {
        label: "7",
        title: "Art",
        blurb: "Investigates algorithmic creativity and human judgments about artistic value.",
      },
      {
        label: "Conclusion",
        title: "Conclusion",
        blurb:
          "Argues for informed human oversight rather than blind trust or total rejection.",
      },
    ],
  },

  {
    number: 19,
    slug: "the-creative-habit",
    title: "The Creative Habit",
    subtitle: "Learn It and Use It for Life",
    author: "Twyla Tharp",
    topic: "Creativity",
    level: "intermediate",
    mode: "practice",
    unit: "chapter",
    pages: 243,
    isbn: "9780743235273",
    edition: "First Simon & Schuster paperback edition",
    sections: [
      {
        label: "1",
        title: "I Walk into a White Room",
        blurb: "Introduces the uncertainty and possibility involved in beginning creative work.",
        pages: [2, 11],
      },
      {
        label: "2",
        title: "Rituals of Preparation",
        blurb: "Shows how reliable rituals reduce resistance and initiate work.",
        pages: [12, 33],
      },
      {
        label: "3",
        title: "Your Creative DNA",
        blurb: "Helps identify personal creative instincts, preferences, and patterns.",
        pages: [34, 59],
      },
      {
        label: "4",
        title: "Harness Your Memory",
        blurb: "Explains how memory supplies creative material and connections.",
        pages: [60, 77],
      },
      {
        label: "5",
        title: "Before You Can Think Out of the Box, You Have to Start with a Box",
        blurb: "Demonstrates how organization and constraints support creativity.",
        pages: [78, 91],
      },
      {
        label: "6",
        title: "Scratching",
        blurb: "Explains how to search widely for the beginnings of an idea.",
        pages: [92, 115],
      },
      {
        label: "7",
        title: "Accidents Will Happen",
        blurb: "Shows how preparation allows creators to benefit from chance.",
        pages: [116, 139],
      },
      {
        label: "8",
        title: "Spine",
        blurb: "Identifies the central idea that holds a creative work together.",
        pages: [140, 159],
      },
      {
        label: "9",
        title: "Skill",
        blurb: "Argues that technique and disciplined practice enable expression.",
        pages: [160, 181],
      },
      {
        label: "10",
        title: "Ruts and Grooves",
        blurb: "Distinguishes productive momentum from repetitive stagnation.",
        pages: [182, 209],
      },
      {
        label: "11",
        title: "An A in Failure",
        blurb: "Treats failure as information and part of creative development.",
        pages: [210, 229],
      },
      {
        label: "12",
        title: "The Long Run",
        blurb: "Examines endurance and sustaining creativity across a lifetime.",
        pages: [230, 243],
      },
    ],
  },

  {
    number: 20,
    slug: "ways-of-seeing",
    title: "Ways of Seeing",
    author: "John Berger",
    topic: "Creativity",
    level: "advanced",
    mode: "interpretive",
    unit: "essay",
    pages: 176,
    note: "Seven essays. Four use words and images; three are primarily pictorial. The essays are numbered rather than titled.",
    sections: [
      {
        label: "1",
        title: "Essay One",
        blurb:
          "Explains how reproduction changes the meaning and authority of works of art.",
      },
      {
        label: "2",
        title: "Essay Two",
        blurb: "Uses images to examine how women have been represented and viewed.",
      },
      {
        label: "3",
        title: "Essay Three",
        blurb:
          "Analyzes the social construction of the male observer and female object in European art.",
      },
      {
        label: "4",
        title: "Essay Four",
        blurb: "Presents a visual essay on possession, status, and representation.",
      },
      {
        label: "5",
        title: "Essay Five",
        blurb: "Examines oil painting as a medium closely connected to property and ownership.",
      },
      {
        label: "6",
        title: "Essay Six",
        blurb: "Uses images to extend the relationship between art, objects, and social value.",
      },
      {
        label: "7",
        title: "Essay Seven",
        blurb:
          "Compares publicity imagery with older oil painting and analyzes consumer desire.",
      },
    ],
  },
];

export const LEVELS = ["foundation", "intermediate", "advanced"];

/** Sections that are actually read. Part headings organise, they do not count. */
export const readableSections = (book) =>
  book.sections.filter((s) => (s.kind ?? "section") === "section");

export default BOOKS;
