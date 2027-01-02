-- One sync rule for the whole system: every table is append-only, deduped by
-- (user_id, client_id), and removal is a tombstone rather than a DELETE. That
-- holds for entries, reviews, habits, habit versions and habit completions
-- alike, so there is never a conflict to resolve and never a row that
-- disappears behind a client's cursor.
--
-- Clients page with the "seq" column, a monotonic per-table counter assigned
-- by the database on insert. It replaces the old created_at watermark, which
-- was wrong: created_at is the *authored* time supplied by the phone, so an
-- entry written days ago but pushed today would land behind a cursor that had
-- already moved past it and never be seen again.
--
-- This file is applied with "npm run init-db", which strips full-line "--"
-- comments and splits the rest on the semicolon character, running each
-- statement in order. So: no semicolons inside string literals, and no DO
-- blocks. Every statement must be safe to re-run against a database that
-- already has data, since this is also how existing deployments pick up new
-- columns and tables.

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    profile_picture_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS verification_codes (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    consumed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- entries and reviews -------------------------------------------------

CREATE TABLE IF NOT EXISTS entries (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER REFERENCES users(id),
    client_id TEXT NOT NULL,
    lesson TEXT NOT NULL,
    quote TEXT NOT NULL,
    author TEXT,
    happened TEXT,
    felt TEXT,
    retired BOOLEAN NOT NULL DEFAULT FALSE,
    retired_at TIMESTAMPTZ,
    retirement_note TEXT,
    origin TEXT NOT NULL DEFAULT 'web',
    source TEXT NOT NULL DEFAULT 'lived',
    source_note TEXT,
    precedent TEXT,
    cue TEXT,
    response TEXT,
    committed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reviews (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER REFERENCES users(id),
    client_id TEXT NOT NULL,
    entry_client_id TEXT NOT NULL,
    appearance_index INTEGER NOT NULL,
    rating INTEGER NOT NULL,
    fired BOOLEAN,
    origin TEXT NOT NULL DEFAULT 'phone',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- habits ---------------------------------------------------------------
-- A habit is an intention you can improve over time. Its text lives in
-- habit_versions rather than on the habit itself, so an edit appends a new
-- version instead of overwriting the old one and the whole history stays
-- readable. Versions are numbered major.minor.patch, with the segment chosen
-- by the author at save time -- the app cannot tell a typo fix from a changed
-- commitment, only you can.

CREATE TABLE IF NOT EXISTS habits (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    entry_client_id TEXT,
    archived_at TIMESTAMPTZ,
    position INTEGER,
    position_updated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS habit_versions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    habit_client_id TEXT NOT NULL,
    major INTEGER NOT NULL DEFAULT 0,
    minor INTEGER NOT NULL DEFAULT 0,
    patch INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    note TEXT,
    at_time TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- local_date is a DATE computed on the device, never an instant. "Did I do it
-- today" must not depend on which timezone the answer is read in, so a habit
-- checked at 11pm stays on that day everywhere. version_client_id records
-- which wording was in force, so an old streak still means what it meant.

CREATE TABLE IF NOT EXISTS habit_completions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    habit_client_id TEXT NOT NULL,
    version_client_id TEXT,
    local_date DATE NOT NULL,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- migrating older deployments -----------------------------------------
-- Everything below brings a database created by an earlier version of this
-- file up to the shape above. All of it is a no-op on a fresh database.

ALTER TABLE entries ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
ALTER TABLE IF EXISTS push_subscriptions ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);

-- Ownership is now structural rather than a convention each query has to
-- remember. Safe because every existing row was already backfilled to an
-- account; it will fail loudly if that is ever untrue, which is the point.

ALTER TABLE entries ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE reviews ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE entries ADD COLUMN IF NOT EXISTS seq BIGSERIAL;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS seq BIGSERIAL;

-- The time of day lives on the version, not on the habit: moving a habit from
-- 7am to 6am changes the promise, so it should leave a trace like any other
-- edit. Stored as plain "HH:MM" local wall-clock text, for the same reason
-- local_date is a date -- 7am means 7am wherever you are standing.

ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS at_time TEXT;

-- The order you drag habits into. This is the one field in the whole system
-- that is deliberately mutable and settled by last-write-wins, rather than
-- appended like everything else: an arrangement is not a promise, and minting
-- a version every time a row is dragged would bury the edits that matter.
-- position_updated_at is what makes the last write identifiable at all.

-- When a reminder was last actually delivered. The spacing rule needs two
-- clocks, not one: an hour since the last rating AND an hour since the last
-- push. Gating on ratings alone makes the spacing a consequence of how fast
-- the queue turns over rather than a property of the notifications, so
-- anything that frees the pending slot lets the next one out at once. The
-- phone learned this the hard way; the server has to agree or the two
-- surfaces will each release a review the other is holding back.

ALTER TABLE IF EXISTS pending_review ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ;

ALTER TABLE habits ADD COLUMN IF NOT EXISTS position INTEGER;
ALTER TABLE habits ADD COLUMN IF NOT EXISTS position_updated_at TIMESTAMPTZ;

ALTER TABLE entries ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS retirement_note TEXT;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'phone';

-- Where a lesson came from, which is not the same question as which device
-- typed it -- "origin" already means web-or-phone and has to keep meaning it.
--
-- A lesson you learned by making the mistake arrives with its episode already
-- attached: the consequence did the encoding, and the entry only has to keep
-- it from fading. A lesson taken from someone else has no such episode. It is
-- a sentence you agree with, and repetition alone turns it into something you
-- can recite fluently without it ever once firing in the moment that needed
-- it. So "source" is not decoration -- it changes what the entry has to
-- prove before the schedule will let it go quiet.
--
-- precedent, cue and response are what a borrowed lesson supplies instead of
-- an episode: the time it nearly happened to you, and the if-then that gives
-- it something to fire on. "cue" rather than "trigger" because TRIGGER is a
-- reserved word and quoting it forever is not worth the nicer name.

ALTER TABLE entries ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'lived';
ALTER TABLE entries ADD COLUMN IF NOT EXISTS source_note TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS precedent TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS cue TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS response TEXT;

-- Capture and commit are separate acts. Anything can be written down; only a
-- committed entry joins the review queue. The cost of committing -- naming a
-- precedent and an if-then -- is the filter that stops the queue filling with
-- quotes that sounded good once, and it is why this is a timestamp rather
-- than a flag: an entry joins the queue where it was committed, not where it
-- was captured, and replay needs to know which moment that was.

ALTER TABLE entries ADD COLUMN IF NOT EXISTS committed_at TIMESTAMPTZ;

-- Backfill, scoped to lived entries so it stays safe to re-run. Every entry
-- written before this column existed was in the queue already, and a lived
-- entry is committed the moment it is written, so a lived row with no
-- committed_at can only be an old one. An uncommitted candidate is always
-- borrowed, so this can never sweep one into the queue behind your back.

UPDATE entries SET committed_at = created_at WHERE committed_at IS NULL AND source = 'lived';

-- Did the situation come up since the last review, and did the lesson fire?
-- The 1/2/3 rating asks how internalized something feels, which you can
-- answer warmly about a lesson you have never once acted on. This is the
-- behavioural half of the same question. NULL means it was never asked or the
-- situation never arose -- only TRUE is evidence.

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS fired BOOLEAN;

CREATE INDEX IF NOT EXISTS entries_committed_idx ON entries (user_id, committed_at);

-- A photo per lesson (private blob paths, size, palette as a JSON array of
-- hex colours). Also added from code by ensureEntryPhotoColumns.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_path TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_thumb_path TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_width INTEGER;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_height INTEGER;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_palette TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS photo_updated_at TIMESTAMPTZ;

-- The reviews -> entries foreign key was on the globally-unique client_id and
-- cannot survive that column losing its unique constraint. Ownership is
-- checked in the route handlers instead, which is where the user_id is known.
-- This has to go first: the unique index below cannot be dropped while a
-- foreign key still depends on it.

ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_entry_client_id_fkey;

-- client_id used to be globally unique, which let one account read another
-- account's row through the insert-conflict fallback. Uniqueness now belongs
-- to the account, so a collision across users is meaningless.

ALTER TABLE entries DROP CONSTRAINT IF EXISTS entries_client_id_key;
ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_client_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS entries_user_client_idx ON entries (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS reviews_user_client_idx ON reviews (user_id, client_id);

-- First-write-wins on a rating: an appearance can only be rated once, whether
-- that rating arrived from the phone or the website. Whichever lands first
-- stands, and the loser is discarded rather than merged.

CREATE UNIQUE INDEX IF NOT EXISTS reviews_appearance_idx
    ON reviews (user_id, entry_client_id, appearance_index);

CREATE UNIQUE INDEX IF NOT EXISTS habits_user_client_idx ON habits (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS habit_versions_user_client_idx
    ON habit_versions (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS habit_completions_user_client_idx
    ON habit_completions (user_id, client_id);

-- One completion per habit per day. Re-checking after an undo reuses the row
-- by clearing its tombstone rather than inserting a second one.

CREATE UNIQUE INDEX IF NOT EXISTS habit_completions_day_idx
    ON habit_completions (user_id, habit_client_id, local_date);

CREATE INDEX IF NOT EXISTS entries_seq_idx ON entries (user_id, seq);
CREATE INDEX IF NOT EXISTS reviews_seq_idx ON reviews (user_id, seq);
CREATE INDEX IF NOT EXISTS habits_seq_idx ON habits (user_id, seq);
CREATE INDEX IF NOT EXISTS habit_versions_seq_idx ON habit_versions (user_id, seq);
CREATE INDEX IF NOT EXISTS habit_completions_seq_idx ON habit_completions (user_id, seq);

CREATE INDEX IF NOT EXISTS habit_versions_habit_idx ON habit_versions (habit_client_id);
CREATE INDEX IF NOT EXISTS habit_completions_habit_idx ON habit_completions (habit_client_id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The phone announces which entry is currently pending so the website can
-- offer the same review, without ever recomputing the schedule itself. One
-- row per user, overwritten on each announcement -- it is a cache of the
-- phone's queue head, not a source of truth.

CREATE TABLE IF NOT EXISTS pending_review (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    entry_client_id TEXT,
    appearance_index INTEGER,
    written_on TEXT,
    unlocks_at TIMESTAMPTZ,
    last_notified_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS entries_created_at_idx ON entries (created_at);
CREATE INDEX IF NOT EXISTS entries_user_id_idx ON entries (user_id);
CREATE INDEX IF NOT EXISTS reviews_created_at_idx ON reviews (created_at);
CREATE INDEX IF NOT EXISTS reviews_user_id_idx ON reviews (user_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx ON push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS verification_codes_email_idx ON verification_codes (email);

-- ---- work: projects, goals, daily notes ------------------------------------
-- The Work section is written from the website only. The phone reads it and
-- never pushes, which is why none of these tables carry the dirty/tombstone
-- bookkeeping the habit tables need: there is exactly one writer, so there is
-- no conflict to resolve. They still carry client_id and seq, because the
-- phone pages them with the same cursor machinery as everything else.

CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    position INTEGER,
    -- A project is never deleted. Finishing one keeps its goals and its whole
    -- daily record readable, the same way archiving a habit does.
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A goal tree, any depth: parent_client_id NULL means it is a main goal, and
-- main goals belong to the project rather than to any one week.
--
-- week_start is the Friday of the week the goal was placed in (weeks run
-- Friday to Thursday; rows from before 2026-10-30 were re-keyed from Monday), and it is
-- written once. A goal still open when its week ends is carried into every
-- week after it until it is cleared, but the row never moves: the carry is
-- derived on read (goalsForWeek in lib/work.ts), so the week you first meant
-- to do it in stays readable and the outline can mark the line as borrowed
-- rather than pretend it was always here.
--
-- There is no cleared flag on a parent. A parent is done when its last leaf
-- is done, so the state is derived on read and can never disagree with itself.
CREATE TABLE IF NOT EXISTS work_goals (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    project_client_id TEXT NOT NULL,
    parent_client_id TEXT,
    title TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    week_start DATE,
    -- Set when the goal is called with # from a daily note. cleared_on is the
    -- local date of the note that called it, not the server's day, so the
    -- export table puts the work in the column you did it in.
    cleared_at TIMESTAMPTZ,
    cleared_on DATE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One note per project per day, plus one project-less note for lines written
-- above any header. Only today's is editable; the previous fourteen days are
-- readable and closed.
CREATE TABLE IF NOT EXISTS work_notes (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    project_client_id TEXT,
    local_date DATE NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Deleting for real, which the app avoids everywhere else and needs here.
-- Finishing a project is the ordinary end of one; this is for the ones that
-- should not have existed -- a test, a typo, a false start. A tombstone rather
-- than a DELETE, because the phone reads these tables through a seq cursor and
-- a row that simply vanishes is a row it never hears about and keeps showing.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE work_notes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE habits ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS projects_user_client_idx ON projects (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS work_goals_user_client_idx ON work_goals (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS work_notes_user_client_idx ON work_notes (user_id, client_id);

-- One note per (project, day). project_client_id is nullable and Postgres
-- treats NULLs as distinct in a unique index, so the coalesce is what actually
-- makes the project-less note a single row instead of a new one per save.
CREATE UNIQUE INDEX IF NOT EXISTS work_notes_day_idx
    ON work_notes (user_id, COALESCE(project_client_id, ''), local_date);

CREATE INDEX IF NOT EXISTS projects_seq_idx ON projects (user_id, seq);
CREATE INDEX IF NOT EXISTS work_goals_seq_idx ON work_goals (user_id, seq);
CREATE INDEX IF NOT EXISTS work_notes_seq_idx ON work_notes (user_id, seq);

CREATE INDEX IF NOT EXISTS work_goals_project_idx ON work_goals (user_id, project_client_id);
CREATE INDEX IF NOT EXISTS work_goals_week_idx ON work_goals (user_id, week_start);
CREATE INDEX IF NOT EXISTS work_notes_date_idx ON work_notes (user_id, local_date);

-- ---- Ideas ---------------------------------------------------------------
-- A subject you decided to actually understand: one curated playlist, its
-- videos, a bank of questions, and the record of every test you have sat.
--
-- Nothing here stores a schedule. The next test's time is derived from the
-- tests already completed and the ten questions from the answers already
-- given, the same way the entry queue is replayed, so the phone and the
-- website reach the same answer without agreeing on any state in between.

CREATE TABLE IF NOT EXISTS ideas (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    title TEXT NOT NULL,
    -- Ordering in the list. The plan gives 1..40 a deliberate sequence.
    position INTEGER NOT NULL DEFAULT 0,
    playlist_url TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idea_videos (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    idea_client_id TEXT NOT NULL,
    -- The YouTube id. Deliberately not unique on its own: six videos sit in
    -- more than one playlist, and idea 33 has no video of its own at all.
    -- Watching one in its own idea must not tick it off in another, so
    -- everything here is keyed by (idea, video) rather than by video.
    video_id TEXT NOT NULL,
    title TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ticking a video is an event, not a column, so unticking is a tombstone and
-- the phone hears about both through the same seq cursor.
CREATE TABLE IF NOT EXISTS idea_video_watches (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    idea_client_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    watched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

-- Questions are immutable once seeded. A wording fix is a new client_id with
-- the old one tombstoned, because idea_answers point at these rows: editing a
-- question in place would leave the history describing a question that no
-- longer exists, which is the one way this log can quietly lie.
CREATE TABLE IF NOT EXISTS idea_questions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    idea_client_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    stem TEXT NOT NULL,
    -- Four options in order; the answer is an index into them rather than a
    -- letter, so shuffling on screen never has to rewrite the record.
    options JSONB NOT NULL,
    answer_index INTEGER NOT NULL,
    why TEXT NOT NULL DEFAULT '',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per completed test. Kept apart from `reviews` on purpose: that
-- table records whether you recalled a lesson and whether it fired, which is
-- a different signal on a different clock, and joining them would drag the
-- phone's existing queue into a schedule it does not need to know about.
CREATE TABLE IF NOT EXISTS idea_reviews (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    idea_client_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    -- 1 for the first test on this idea, counting up. The question clock is
    -- measured in tests, so this is what "how long since I saw it" means.
    test_index INTEGER NOT NULL,
    score INTEGER NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idea_answers (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    idea_client_id TEXT NOT NULL,
    review_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    test_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A test in progress, one row per answered question.
--
-- This is the one table in the system that is deliberately temporary. Marking
-- has to happen the moment an option is tapped -- that is where the teaching
-- is -- but the verdict cannot simply be handed to the page and trusted back,
-- or knowing the answer to question three would let a client report a score
-- it did not earn, and a flattering score buys a longer gap on nothing. So
-- the server marks each answer here as it arrives and reads its own rows when
-- the tenth lands.
--
-- Abandoning a test deletes these rows and leaves no trace, which is what
-- makes stopping halfway free: an unfinished sitting is not a bad score, it
-- is no sitting at all.
CREATE TABLE IF NOT EXISTS idea_attempts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    idea_client_id TEXT NOT NULL,
    review_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    chosen_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One verdict per question per sitting. A second tap on the same question --
-- a retry, a double click -- must not overwrite the first: the first answer
-- is the one that was given cold, and the one the page has already shown a
-- verdict for.
CREATE UNIQUE INDEX IF NOT EXISTS idea_attempts_once_idx
    ON idea_attempts (user_id, review_client_id, question_client_id);
CREATE INDEX IF NOT EXISTS idea_attempts_review_idx ON idea_attempts (user_id, review_client_id);

CREATE UNIQUE INDEX IF NOT EXISTS ideas_user_client_idx ON ideas (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS idea_questions_user_client_idx ON idea_questions (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS idea_reviews_user_client_idx ON idea_reviews (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS idea_videos_idea_video_idx ON idea_videos (user_id, idea_client_id, video_id);

-- A test completed on two devices must count once, not twice, or every later
-- due time shifts.
CREATE UNIQUE INDEX IF NOT EXISTS idea_reviews_index_idx ON idea_reviews (user_id, idea_client_id, test_index);
CREATE UNIQUE INDEX IF NOT EXISTS idea_answers_once_idx ON idea_answers (user_id, review_client_id, question_client_id);

CREATE INDEX IF NOT EXISTS ideas_seq_idx ON ideas (user_id, seq);
CREATE INDEX IF NOT EXISTS idea_videos_seq_idx ON idea_videos (user_id, seq);
CREATE INDEX IF NOT EXISTS idea_video_watches_seq_idx ON idea_video_watches (user_id, seq);
CREATE INDEX IF NOT EXISTS idea_questions_seq_idx ON idea_questions (user_id, seq);
CREATE INDEX IF NOT EXISTS idea_reviews_seq_idx ON idea_reviews (user_id, seq);
CREATE INDEX IF NOT EXISTS idea_answers_seq_idx ON idea_answers (user_id, seq);

CREATE INDEX IF NOT EXISTS idea_videos_idea_idx ON idea_videos (user_id, idea_client_id);
CREATE INDEX IF NOT EXISTS idea_questions_idea_idx ON idea_questions (user_id, idea_client_id);
CREATE INDEX IF NOT EXISTS idea_reviews_idea_idx ON idea_reviews (user_id, idea_client_id);
CREATE INDEX IF NOT EXISTS idea_answers_idea_idx ON idea_answers (user_id, idea_client_id);

-- ---- books ----------------------------------------------------------------
-- The twenty-book curriculum, and the record of working through it.
--
-- The split that matters here is between the catalog -- books, their sections,
-- their questions -- and the work. The catalog is reference material carried
-- in from content/books by "npm run seed-books"; it is upserted and may be
-- corrected in place. The work is history: sessions, answers, commitments and
-- friction checks are appended and never rewritten, the same rule the rest of
-- the system runs on, because a session that recorded what you believed in
-- March must keep saying that in June.
--
-- Two exceptions to append-only, both deliberate and both about current state
-- rather than history: books.status (which book you are reading now) and
-- books.notes. A status is not a promise, the same argument that makes
-- habits.position mutable.

CREATE TABLE IF NOT EXISTS books (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT,
    author TEXT NOT NULL,
    translator TEXT,
    topic TEXT NOT NULL,
    level TEXT NOT NULL,
    mode TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'chapter',
    pages INTEGER,
    isbn TEXT,
    edition TEXT,
    note TEXT,
    pending_contents TEXT,
    status TEXT NOT NULL DEFAULT 'unread',
    status_updated_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    notes TEXT NOT NULL DEFAULT '',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- number is the position in the curriculum, 1 to 20. The reading order is
-- chosen in the app, so this orders the shelf rather than dictating a sequence.
-- level is foundation, intermediate or advanced.
-- mode is practice or interpretive. A practice book closes a section with an
-- Act commitment, an interpretive one with a Notice commitment. A section may
-- override this; see book_sections.mode.
-- unit is what this book calls its parts: chapter, book, essay, section.
-- Displayed rather than assumed, because Meditations has books and Berger has
-- essays.
-- pending_contents is set when the edition's contents are not yet verified.
-- Such a book still appears on the shelf but cannot be started, rather than
-- being seeded with chapter titles that do not match the copy in hand.
-- status is unread, reading, finished or set_aside.

-- kind distinguishes a unit of reading from a part heading. Essentialism has
-- four parts and Rovelli three; they have no pages and nothing to read, and
-- without this they become empty workouts that can never be completed.

CREATE TABLE IF NOT EXISTS book_sections (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    book_client_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'section',
    label TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    blurb TEXT NOT NULL DEFAULT '',
    page_start INTEGER,
    page_end INTEGER,
    mode TEXT,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ordinal is the stable position within the book, counting group headings, so
-- a section keeps its identity if a later one is split.
-- page_start and page_end are edition-dependent and mostly unverified. Null is
-- the normal case and nothing may depend on these being present.
-- mode overrides the book's mode. Frankl is testimony through Part One and a
-- working method in Part Two; saying so per section is cheaper than inventing
-- a third book-level mode.

-- Three questions a section, authored per book rather than all at once: 236
-- readable sections would be some seven hundred questions, and distractors
-- written before the book is read are the transparent kind. A section with no
-- questions yet still runs its workout and simply skips the check.
--
-- Immutable once seeded, like idea_questions and for the same reason:
-- book_answers point here, and rewording one in place would leave the record
-- describing a question that no longer exists. To fix one, give it a new
-- client_id and tombstone the old.

CREATE TABLE IF NOT EXISTS book_questions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    book_client_id TEXT NOT NULL,
    section_ordinal INTEGER NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    stem TEXT NOT NULL,
    options TEXT[] NOT NULL,
    answer_index INTEGER NOT NULL,
    rationales TEXT[] NOT NULL DEFAULT '{}',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- rationales holds one line per option saying why it is right or wrong, so a
-- miss teaches instead of only scoring. Same length as options.

-- One session is one pass through one section: the two questions asked before
-- reading, then the seven answered from memory afterwards. The fields are the
-- reading template as written, kept as separate columns rather than a blob so
-- that a later screen can ask what you have been questioning lately.

CREATE TABLE IF NOT EXISTS book_sessions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    book_client_id TEXT NOT NULL,
    section_ordinal INTEGER NOT NULL,
    local_date DATE NOT NULL,
    planned_pages INTEGER,
    completed_pages INTEGER,
    reading_minutes INTEGER,
    difficulty INTEGER,
    expectation TEXT NOT NULL DEFAULT '',
    prior_belief TEXT NOT NULL DEFAULT '',
    central_claim TEXT NOT NULL DEFAULT '',
    idea_one TEXT NOT NULL DEFAULT '',
    idea_two TEXT NOT NULL DEFAULT '',
    idea_three TEXT NOT NULL DEFAULT '',
    strongest_passage TEXT NOT NULL DEFAULT '',
    disagreement TEXT NOT NULL DEFAULT '',
    connection TEXT NOT NULL DEFAULT '',
    connection_entry_client_id TEXT,
    practical_application TEXT NOT NULL DEFAULT '',
    carried_question TEXT NOT NULL DEFAULT '',
    entry_client_id TEXT,
    read_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- local_date is computed on the device, like habit_completions.local_date:
-- which day you read on must not depend on where the answer is read back.
-- expectation and prior_belief are asked before reading; everything from
-- central_claim to carried_question is answered afterwards, closed book.
-- connection_entry_client_id records the connection when it points at
-- something already in Anchor rather than at a memory. This is the cross-link
-- between books.
-- entry_client_id is the lesson and quote this section produced, once
-- extracted. It is a normal entry: it enters the review queue with everything
-- else.

-- Every attempt, not the latest one. What you first believed is the record
-- that makes the next round of distractors real rather than invented.

CREATE TABLE IF NOT EXISTS book_answers (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    session_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    chosen_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The step that makes a book do something. An Act commitment is "when X, I do
-- Y"; a Notice commitment is "when X, I see it as Y". Both carry a cue,
-- because a commitment without one is a resolution and dies in week two.
--
-- habit_client_id links to the habit this became, so a book's page can show
-- what it caused rather than only what was read.

CREATE TABLE IF NOT EXISTS book_commits (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    book_client_id TEXT NOT NULL,
    section_ordinal INTEGER NOT NULL,
    session_client_id TEXT,
    kind TEXT NOT NULL,
    cue TEXT NOT NULL,
    response TEXT NOT NULL,
    anchor TEXT NOT NULL DEFAULT '',
    habit_client_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- kind is act or notice.

-- There is deliberately no table here for "did it hold under pressure".
-- reviews.fired already asks exactly that, and lib/schedule.ts already holds a
-- borrowed lesson at rung 4 until one review reports the situation came up and
-- the lesson met it. A book lesson is a borrowed lesson -- source "learned",
-- with the book and section as its source_note -- so it inherits the whole
-- mechanism: it circles close, the review asks whether it fired, and it climbs
-- the ladder only on evidence. A second friction log beside that would ask the
-- same question in a place the schedule could not hear the answer.

-- The closing word on a finished book, written on the screen that also asks
-- which book is next. Deliberately shaped like entry retirement.

CREATE TABLE IF NOT EXISTS book_completions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    book_client_id TEXT NOT NULL,
    closing_note TEXT NOT NULL DEFAULT '',
    finished_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Brings a database created before the workout gained a read step up to date.

ALTER TABLE book_sessions ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS books_user_client_idx ON books (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_sections_ordinal_idx ON book_sections (user_id, book_client_id, ordinal);
CREATE UNIQUE INDEX IF NOT EXISTS book_questions_user_client_idx ON book_questions (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_sessions_user_client_idx ON book_sessions (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_commits_user_client_idx ON book_commits (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_completions_user_client_idx ON book_completions (user_id, client_id);

-- One live session per section. A section re-read later reuses its session
-- rather than starting a second, so the workout has one record to fill in
-- across the days between starting and finishing it.

CREATE UNIQUE INDEX IF NOT EXISTS book_sessions_section_idx ON book_sessions (user_id, book_client_id, section_ordinal);

-- Answering the same question twice inside one session counts once, whichever
-- landed first, matching how a rating is settled.

CREATE UNIQUE INDEX IF NOT EXISTS book_answers_once_idx ON book_answers (user_id, session_client_id, question_client_id);

-- One friction check per commitment per day.


CREATE INDEX IF NOT EXISTS books_seq_idx ON books (user_id, seq);
CREATE INDEX IF NOT EXISTS book_sections_seq_idx ON book_sections (user_id, seq);
CREATE INDEX IF NOT EXISTS book_questions_seq_idx ON book_questions (user_id, seq);
CREATE INDEX IF NOT EXISTS book_sessions_seq_idx ON book_sessions (user_id, seq);
CREATE INDEX IF NOT EXISTS book_answers_seq_idx ON book_answers (user_id, seq);
CREATE INDEX IF NOT EXISTS book_commits_seq_idx ON book_commits (user_id, seq);

CREATE INDEX IF NOT EXISTS book_sections_book_idx ON book_sections (user_id, book_client_id);
CREATE INDEX IF NOT EXISTS book_questions_section_idx ON book_questions (user_id, book_client_id, section_ordinal);
CREATE INDEX IF NOT EXISTS book_sessions_book_idx ON book_sessions (user_id, book_client_id);
CREATE INDEX IF NOT EXISTS book_commits_book_idx ON book_commits (user_id, book_client_id);

-- ---- People --------------------------------------------------------------
-- A mind map about someone you care to remember properly: what they like,
-- what they do not, what to watch for. The shape is the Work goal tree with
-- the two axes Work needs and this does not -- time and doneness -- taken
-- out. A note about a person is never "done", and it does not belong to a
-- week, so there is no cleared_at here and no week_start.
--
-- The website is the only writer, exactly as in Work: one writer, so there is
-- nothing to reconcile. The phone reads these tables and shows them.

CREATE TABLE IF NOT EXISTS people (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    photo_url TEXT,
    position INTEGER,
    -- Archiving is the ordinary end: someone you have stopped adding to, whose
    -- map you still want to be able to read. Deleting is the other case.
    archived_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One line of the map. parent_client_id NULL means a top-level branch, and
-- the branches are yours to name -- nothing here fixes "Likes" and "Dislikes"
-- as headings, because the interesting things about a person rarely divide
-- that neatly.
--
-- reminder marks a line written with a leading #. Those are the sentences the
-- daily reminder may choose from. A person with no marked line is skipped
-- rather than reminded with their name alone, which would say nothing.
CREATE TABLE IF NOT EXISTS person_notes (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    person_client_id TEXT NOT NULL,
    parent_client_id TEXT,
    title TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    reminder BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every reminder that has been delivered, appended and never rewritten.
--
-- No rotation state is stored anywhere. Which person is due, and which of
-- their marked lines goes out, is derived by replaying this log: the person
-- longest unreminded is next, and within them the line longest unsent. That
-- is the same discipline the review queue follows, and it means a reinstall
-- rebuilds the rotation exactly rather than starting the cycle again.
--
-- The phone is the only writer here, because the phone is what fires the
-- daily reminder at a local hour the server cannot know.
CREATE TABLE IF NOT EXISTS person_reminders (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    person_client_id TEXT NOT NULL,
    note_client_id TEXT NOT NULL,
    sent_on DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS people_user_client_idx ON people (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS person_notes_user_client_idx ON person_notes (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS person_reminders_user_client_idx ON person_reminders (user_id, client_id);

-- One reminder a day. Two devices that both wake up cannot double-send, and a
-- retry after a lost response lands on the row that already exists.

CREATE UNIQUE INDEX IF NOT EXISTS person_reminders_day_idx ON person_reminders (user_id, sent_on);

CREATE INDEX IF NOT EXISTS people_seq_idx ON people (user_id, seq);
CREATE INDEX IF NOT EXISTS person_notes_seq_idx ON person_notes (user_id, seq);
CREATE INDEX IF NOT EXISTS person_reminders_seq_idx ON person_reminders (user_id, seq);

CREATE INDEX IF NOT EXISTS person_notes_person_idx ON person_notes (user_id, person_client_id);

-- ---- Goals ---------------------------------------------------------------
-- A goal is fifty steps in seven groups, and none of it is stored here: the
-- ladder lives in content/goals and is carried in by seed-goals. What these
-- tables hold is only what you have done against it.
--
-- Nothing derived is stored either. Which group is open, how many steps are
-- active, whether a step has passed -- all of it is read off these rows, the
-- same way a parent goal in Work has no state of its own. A second copy of the
-- truth is a second thing to disagree with.
--
-- There are no hours anywhere in this section, and that is a design decision
-- rather than an omission. A step is done when its proof is true, not when
-- time has been spent, because time spent is exactly the measure that lets you
-- feel finished without being it.

CREATE TABLE IF NOT EXISTS goals (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    slug TEXT NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT,
    -- The ladder itself, as one document: fifty steps and seven groups,
    -- carried across from content/goals by seed-goals.
    --
    -- One column rather than ten, because the ladder is a document and the
    -- app never queries inside it -- it reads the whole thing to draw a page.
    -- Mirroring the file as tables would invent a second shape to keep in
    -- step with the first, for no question anybody asks of it.
    ladder JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Set when you walk the ladder and say where you already stand. Until
    -- then the goal has not started and shows the placement instead.
    placed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per step you have touched. A step nobody has started has no row,
-- which is why the ladder can be fifty long while the table stays small.
--
-- started_at and passed_at are both nullable and both meaningful: a row with
-- neither is one you ticked during placement as already true, which is not the
-- same as having worked it here.
CREATE TABLE IF NOT EXISTS goal_steps (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    goal_slug TEXT NOT NULL,
    step_number INTEGER NOT NULL,
    started_at TIMESTAMPTZ,
    passed_at TIMESTAMPTZ,
    -- True for a step you marked as already true when you walked the ladder,
    -- rather than one you worked. The distinction is worth keeping: a step
    -- claimed at placement was never proved to anybody, including you.
    placed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which proof criteria are met. Indexed by position in the authored list,
-- because the criteria are content and content is addressed by where it sits.
--
-- Editing a step's proof in content/goals therefore re-points these rows. That
-- is a real hazard and the reason check-goals asserts the count: adding a
-- criterion in the middle would silently mark the wrong one as met.
CREATE TABLE IF NOT EXISTS goal_criteria (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    goal_slug TEXT NOT NULL,
    step_number INTEGER NOT NULL,
    criterion_index INTEGER NOT NULL,
    met_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A problem that beat you.
--
-- This is the only thing in Goals that comes back on its own. Once a week the
-- starred problems return, book closed, and a star clears only when you
-- produce it cold -- which is what makes the list a record of what you cannot
-- do rather than a list of things you have seen.
--
-- attempts counts the times it has beaten you. It is not a score. A problem
-- that has beaten you three times is the most useful sentence in the section.
CREATE TABLE IF NOT EXISTS goal_starred (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    goal_slug TEXT NOT NULL,
    step_number INTEGER NOT NULL,
    label TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_tried_on DATE,
    cleared_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The habits and Work projects serving a goal. Direction, never arithmetic:
-- nothing here is counted towards anything. It answers "what am I actually
-- doing about this", and exposes a goal with nothing under it as neglected,
-- which is the honest thing for the page to say.
CREATE TABLE IF NOT EXISTS goal_sources (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    goal_slug TEXT NOT NULL,
    kind TEXT NOT NULL,
    ref_client_id TEXT NOT NULL,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS goals_user_slug_idx ON goals (user_id, slug);
CREATE UNIQUE INDEX IF NOT EXISTS goal_steps_idx ON goal_steps (user_id, goal_slug, step_number);
CREATE UNIQUE INDEX IF NOT EXISTS goal_criteria_idx
    ON goal_criteria (user_id, goal_slug, step_number, criterion_index);
CREATE UNIQUE INDEX IF NOT EXISTS goal_starred_user_client_idx ON goal_starred (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS goal_sources_idx
    ON goal_sources (user_id, goal_slug, kind, ref_client_id);

CREATE INDEX IF NOT EXISTS goals_seq_idx ON goals (user_id, seq);
CREATE INDEX IF NOT EXISTS goal_steps_seq_idx ON goal_steps (user_id, seq);
CREATE INDEX IF NOT EXISTS goal_criteria_seq_idx ON goal_criteria (user_id, seq);
CREATE INDEX IF NOT EXISTS goal_starred_seq_idx ON goal_starred (user_id, seq);

-- ---- roadmaps --------------------------------------------------------------
--
-- A roadmap is a big goal written out in full beforehand: every step already
-- typed, in categories, with prerequisites between steps. Nothing is authored
-- day to day. You pick an unlocked step, do it, and mark it done -- a click on
-- the website or on the phone, never a # in a note. That is the difference
-- from work_goals, which stay exactly as they are for the week's own jobs.
--
-- The steps are seeded from content/roadmaps (scripts/seed-roadmap.mjs), so
-- the plan lives in the repo and a re-seed can correct a title or an estimate
-- without touching progress.
CREATE TABLE IF NOT EXISTS roadmaps (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    title TEXT NOT NULL,
    note TEXT,
    start_date DATE NOT NULL,
    -- The hours a week you mean to give it. Deadlines were planned from this.
    weekly_hours NUMERIC NOT NULL,
    -- How much faster than the video you expect to go. A step's estimate is
    -- video hours x hardship / speed_factor.
    speed_factor NUMERIC NOT NULL DEFAULT 1,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Deadlines live on the category, not the step, because steps are taken in
-- any order. original_deadline is written once at seed time, so a shifted
-- deadline still shows the date it was first meant for.
CREATE TABLE IF NOT EXISTS roadmap_categories (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    roadmap_client_id TEXT NOT NULL,
    title TEXT NOT NULL,
    source_url TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    deadline DATE NOT NULL,
    original_deadline DATE NOT NULL,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One step. prereqs and also_categories are id lists rather than join tables
-- because they are only ever read whole, alongside the step. A step shared by
-- two categories (the same playlist in both courses) belongs to one and is
-- counted in the other.
--
-- started_at / done_at are the step's only mutable state. done_log_line is the
-- exact line the done click wrote into that day's work note, kept so undo
-- removes that line and nothing else.
CREATE TABLE IF NOT EXISTS roadmap_nodes (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    roadmap_client_id TEXT NOT NULL,
    category_client_id TEXT NOT NULL,
    also_category_client_ids TEXT[] NOT NULL DEFAULT '{}',
    title TEXT NOT NULL,
    source_url TEXT,
    video_count INTEGER NOT NULL DEFAULT 0,
    base_hours NUMERIC NOT NULL,
    hardship NUMERIC NOT NULL DEFAULT 1,
    estimated BOOLEAN NOT NULL DEFAULT FALSE,
    prereq_client_ids TEXT[] NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL DEFAULT 0,
    started_at TIMESTAMPTZ,
    done_at TIMESTAMPTZ,
    done_on DATE,
    done_log_line TEXT,
    -- When started/done last changed, so a late push from the phone cannot
    -- undo a newer click on the website.
    state_updated_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Time spent, measured only by the phone's start/stop button. ended_at is null
-- while the timer runs. A session is re-pushed as it changes, so it upserts.
CREATE TABLE IF NOT EXISTS roadmap_timer_sessions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    node_client_id TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,
    auto_paused BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- What a career plan needs and a course does not. detail is why the step
-- matters and done_when is what has to be true to call it done; a video
-- playlist answers both by itself, so both are nullable. layout is how the
-- website first opens the roadmap, 'list' or 'map'. The site reads a missing
-- column as null / 'list', so it may be deployed before this has run.
ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS layout TEXT DEFAULT 'list';
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS detail TEXT;
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS done_when TEXT;

-- A roadmap can be walked in levels, one stretch of time after another. They
-- are only ever read whole, with the roadmap, so they are a list on its row
-- (see RoadmapLevel in lib/roadmapLevels.ts) and a category names its own by
-- id. Null in either place is a roadmap without levels. Like a deadline, a
-- level's dates are written once by the seed and moved only by the shift.
ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS levels JSONB;
ALTER TABLE roadmap_categories ADD COLUMN IF NOT EXISTS level_id TEXT;

-- extra_time marks a category worked outside the planned hours a week. A bonus
-- step is optional and holds nothing up. links are [{label, url}] beside the
-- one source_url. due_date is moved by the shift like a deadline, and
-- original_due_date is what the file says, so the difference is the delay.
ALTER TABLE roadmap_categories ADD COLUMN IF NOT EXISTS extra_time BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS bonus BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS links JSONB;
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS original_due_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS roadmaps_user_client_idx ON roadmaps (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS roadmap_categories_user_client_idx ON roadmap_categories (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS roadmap_nodes_user_client_idx ON roadmap_nodes (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS roadmap_timer_sessions_user_client_idx ON roadmap_timer_sessions (user_id, client_id);
CREATE INDEX IF NOT EXISTS roadmaps_seq_idx ON roadmaps (user_id, seq);
CREATE INDEX IF NOT EXISTS roadmap_categories_seq_idx ON roadmap_categories (user_id, seq);
CREATE INDEX IF NOT EXISTS roadmap_nodes_seq_idx ON roadmap_nodes (user_id, seq);
CREATE INDEX IF NOT EXISTS roadmap_timer_sessions_seq_idx ON roadmap_timer_sessions (user_id, seq);
CREATE INDEX IF NOT EXISTS roadmap_timer_sessions_node_idx ON roadmap_timer_sessions (user_id, node_client_id);

-- ---- admin: health reports -------------------------------------------------
-- The admin page asks "is anything broken", and the server cannot see the
-- phone's alarms or the outcome of a push unless someone writes them down.
-- One row per (user, source), overwritten on each report: 'phone' is sent on
-- every sync, 'push' after each web push attempt, 'cron' on each cron run.
-- It is a latest-value cache, not a log.

CREATE TABLE IF NOT EXISTS status_reports (
    user_id INTEGER NOT NULL REFERENCES users(id),
    source TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}',
    reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, source)
);

-- ---- money -----------------------------------------------------------------
-- Income, spend and transfers, subscriptions, accounts and the budgets. Unlike most
-- tables above these are edited after they are written, from two places, so
-- they settle by last write wins: updated_at is the time of the edit as the
-- device that made it saw it, and an older edit never overwrites a newer one.
-- A removal is a tombstone (deleted_at), so the other device hears about it.
-- seq moves to the end of the sequence on every accepted write, which is what
-- lets "everything after N" see an edit and not only an insert.
--
-- Amounts are whole minor units (kurus). Dates are plain text, yyyy-mm-dd as
-- the device wrote them, so no timezone can move a day.

CREATE TABLE IF NOT EXISTS money_entries (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    amount_minor BIGINT NOT NULL,
    income BOOLEAN NOT NULL,
    category TEXT NOT NULL,
    account TEXT NOT NULL,
    note TEXT,
    local_date TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS money_subscriptions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    amount_minor BIGINT NOT NULL,
    cadence TEXT NOT NULL,
    start_date TEXT NOT NULL,
    account TEXT NOT NULL,
    ended_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

-- Where money sits: cash, a bank account, a credit card. Entries name their
-- account as text (account, and to_account for a transfer), so a balance is
-- the opening amount plus everything noted against the name. A card's balance
-- is usually negative: it is what you owe. Replaced money_cards, which held
-- only cards and never balances.
DROP TABLE IF EXISTS money_cards;

CREATE TABLE IF NOT EXISTS money_accounts (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    opening_minor BIGINT NOT NULL DEFAULT 0,
    cashback_percent DOUBLE PRECISION NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

-- A transfer moves money between two of your accounts (cash out of the bank,
-- paying the card off). It is an entry with to_account set: never income,
-- never spending, so it changes balances and nothing else.
ALTER TABLE money_entries ADD COLUMN IF NOT EXISTS to_account TEXT;

-- One row per account. No seq: it is one small row, returned whole on every
-- pull, and each side keeps whichever copy is newer.
CREATE TABLE IF NOT EXISTS money_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    weekly_budget_minor BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 0 means no monthly budget: the week runs on weekly_budget_minor alone. Set,
-- it decides the week instead (see weekLimit in lib/money.ts).
ALTER TABLE money_settings ADD COLUMN IF NOT EXISTS monthly_budget_minor BIGINT NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS money_entries_user_client_idx ON money_entries (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS money_subscriptions_user_client_idx ON money_subscriptions (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS money_accounts_user_client_idx ON money_accounts (user_id, client_id);
CREATE INDEX IF NOT EXISTS money_entries_seq_idx ON money_entries (user_id, seq);
CREATE INDEX IF NOT EXISTS money_subscriptions_seq_idx ON money_subscriptions (user_id, seq);
CREATE INDEX IF NOT EXISTS money_accounts_seq_idx ON money_accounts (user_id, seq);

-- ---- calendar --------------------------------------------------------------
-- The week laid out an hour at a time, 09:00 to midnight, plus one line for
-- the day as a whole (hour NULL). Each hour holds two texts: what you meant to
-- do (plan) and what you did (actual), so the gap between them is readable.
--
-- client_id is not a random uuid here but the slot's own name, the date and
-- the hour (2026-10-30@09, 2026-10-30@day), so the phone and the website
-- writing the same hour land on the same row instead of making two. Both
-- sides edit, so it settles by last write wins like money does, and seq moves
-- on every accepted write. Clearing a slot is writing it empty, which is why
-- there is no deleted_at.

CREATE TABLE IF NOT EXISTS calendar_slots (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    local_date TEXT NOT NULL,
    hour SMALLINT,
    plan TEXT NOT NULL DEFAULT '',
    actual TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS calendar_slots_user_client_idx ON calendar_slots (user_id, client_id);
CREATE INDEX IF NOT EXISTS calendar_slots_seq_idx ON calendar_slots (user_id, seq);
CREATE INDEX IF NOT EXISTS calendar_slots_date_idx ON calendar_slots (user_id, local_date);

-- Weeks moved from Monday to Friday on 2026-10-30. A goal placed in a Monday
-- week is re-keyed to the Friday before it, the week its Monday to Thursday
-- now belong to (the same answer weekStart gives an old Monday). Safe to run
-- again: nothing writes a Monday any more, so once done it matches no rows.
UPDATE work_goals
SET week_start = week_start - 3,
    seq = nextval(pg_get_serial_sequence('work_goals', 'seq'))
WHERE week_start IS NOT NULL AND EXTRACT(ISODOW FROM week_start) = 1;

-- The calendar's one-tap "did it": the plan for the hour happened as planned.
-- Only an hour with a plan can be done (readSlot in lib/calendar.ts).
ALTER TABLE calendar_slots ADD COLUMN IF NOT EXISTS done BOOLEAN NOT NULL DEFAULT FALSE;

-- Books, hardened 2026-10-30. The one-book-at-a-time rule now holds in the
-- database too, not only in the status route. A section gets one commitment
-- (a second press used to make a second habit), and a book one completion.
CREATE UNIQUE INDEX IF NOT EXISTS books_one_reading_idx ON books (user_id) WHERE status = 'reading' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS book_commits_session_idx ON book_commits (user_id, session_client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_completions_book_idx ON book_completions (user_id, book_client_id);

-- ---- habits with a goal (2026-12) -------------------------------------------
-- A daily amount in a unit you name ("10 pages") and, optionally, a finish
-- line ("320"). It lives on the version, so a changed goal leaves a trace like
-- changed wording. goal_started_on is the first day this run counts (a "next
-- one" starts a new run on the same habit); goal_base is what was done before
-- it; goal_plan_from is when the current plan was drawn; goal_done_on is set
-- once the finish line is celebrated. The day's amount lives on the
-- completion; NULL there is a plain tick, which counts as the daily amount.
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_daily INTEGER;
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_unit TEXT;
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_total INTEGER;
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_base INTEGER NOT NULL DEFAULT 0;
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_started_on DATE;
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_plan_from DATE;
ALTER TABLE habit_versions ADD COLUMN IF NOT EXISTS goal_done_on DATE;
ALTER TABLE habit_completions ADD COLUMN IF NOT EXISTS amount INTEGER;

-- ---- book exams ------------------------------------------------------------
-- A finished book gets an exam that comes back on the same widening ladder as
-- an idea's test (lib/ideas.ts): ten questions, eight to pass, 3 to 41 days.
-- The questions are book_questions rows with section_ordinal 0 (the book as a
-- whole, not a chapter), seeded from content/books/exams/<slug>.md. These three
-- tables are idea_reviews, idea_answers and idea_attempts again, keyed by book.

CREATE TABLE IF NOT EXISTS book_exams (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    book_client_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    test_index INTEGER NOT NULL,
    score INTEGER NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS book_exam_answers (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    book_client_id TEXT NOT NULL,
    review_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    test_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A sitting in progress, temporary like idea_attempts: marked per tap, filed
-- whole at the end, deleted on abandon.
CREATE TABLE IF NOT EXISTS book_exam_attempts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    book_client_id TEXT NOT NULL,
    review_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    chosen_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS book_exams_user_client_idx ON book_exams (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_exams_index_idx ON book_exams (user_id, book_client_id, test_index);
CREATE INDEX IF NOT EXISTS book_exams_seq_idx ON book_exams (user_id, seq);
CREATE UNIQUE INDEX IF NOT EXISTS book_exam_answers_once_idx ON book_exam_answers (user_id, review_client_id, question_client_id);
CREATE INDEX IF NOT EXISTS book_exam_answers_book_idx ON book_exam_answers (user_id, book_client_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_exam_attempts_once_idx ON book_exam_attempts (user_id, review_client_id, question_client_id);

-- ---- the jar ---------------------------------------------------------------
-- Three goals with a photo, paid for by the weeks you stay under your limit
-- (lib/jar.ts). Both the phone and the website edit a goal, so it settles by
-- last write wins like money, and seq moves on every accepted write.
--
-- current_price_minor is the server's: the price watcher (api/cron/prices)
-- writes it from the goal's link, and neither device ever sends it. A new
-- typed price clears it, since it was a price for what you typed before.
-- notified_price_minor is the lowest price you have been told about, so a
-- drop notifies once and a price that bounces back up and down again does
-- not repeat itself.
CREATE TABLE IF NOT EXISTS jar_goals (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    slot SMALLINT NOT NULL,
    name TEXT NOT NULL,
    price_minor BIGINT NOT NULL,
    link TEXT,
    photo_url TEXT,
    current_price_minor BIGINT,
    notified_price_minor BIGINT,
    price_checked_at TIMESTAMPTZ,
    price_error TEXT,
    claimed_at TIMESTAMPTZ,
    claimed_price_minor BIGINT,
    retired_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS jar_goals_user_client_idx ON jar_goals (user_id, client_id);
CREATE INDEX IF NOT EXISTS jar_goals_seq_idx ON jar_goals (user_id, seq);

-- The limit each closed week ran on, written once when it closes, by whichever
-- side sees it first. Changing the budget later moves the weeks ahead, never
-- one already in the Jar. Small and returned whole on every pull.
CREATE TABLE IF NOT EXISTS jar_weeks (
    user_id INTEGER NOT NULL REFERENCES users(id),
    week_start TEXT NOT NULL,
    limit_minor BIGINT NOT NULL,
    PRIMARY KEY (user_id, week_start)
);

-- The day the Jar started counting: the first goal ever saved. The earlier
-- of two devices' days wins.
CREATE TABLE IF NOT EXISTS jar_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    start_date TEXT NOT NULL
);

-- ---- wardrobe ---------------------------------------------------------------
-- Personal 3D Twin, Closet, Outfits, and Async GPU Worker Queue.
-- All user-owned tables carry user_id so deleteUserAndData() removes rows
-- automatically, while private blob paths are collected via wardrobeDb.ts.

CREATE TABLE IF NOT EXISTS wardrobe_profiles (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    height_cm NUMERIC(5,1),
    chest_cm NUMERIC(5,1),
    waist_cm NUMERIC(5,1),
    hips_cm NUMERIC(5,1),
    shoulder_cm NUMERIC(5,1),
    inseam_cm NUMERIC(5,1),
    preferred_fit TEXT NOT NULL DEFAULT 'regular',
    active_avatar_id INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wardrobe_avatars (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    label TEXT NOT NULL DEFAULT 'My 3D Twin',
    status TEXT NOT NULL DEFAULT 'uploading',
    raw_video_path TEXT,
    splat_path TEXT,
    cameras_path TEXT,
    thumbnail_path TEXT,
    canonical_renders_json JSONB NOT NULL DEFAULT '{}',
    height_scale_factor NUMERIC(8,4),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wardrobe_garments (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    front_path TEXT NOT NULL,
    back_path TEXT,
    cutout_front_path TEXT,
    size_label TEXT,
    fit_type TEXT NOT NULL DEFAULT 'regular',
    color_note TEXT,
    fabric_note TEXT,
    source_url TEXT,
    jar_goal_client_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wardrobe_outfits (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    avatar_id INTEGER,
    garment_ids_json JSONB NOT NULL DEFAULT '[]',
    fit_overrides_json JSONB NOT NULL DEFAULT '{}',
    preview_renders_json JSONB NOT NULL DEFAULT '{}',
    baked_splat_path TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wardrobe_jobs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    job_type TEXT NOT NULL,
    target_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    progress_pct SMALLINT NOT NULL DEFAULT 0,
    stage_label TEXT NOT NULL DEFAULT 'Queued',
    payload_json JSONB NOT NULL DEFAULT '{}',
    result_json JSONB NOT NULL DEFAULT '{}',
    error_message TEXT,
    heartbeat_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wardrobe_worker_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    label TEXT NOT NULL DEFAULT 'Colab GPU Worker',
    token_hash TEXT NOT NULL,
    token_prefix TEXT NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wardrobe_avatars_user_idx ON wardrobe_avatars (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wardrobe_garments_user_idx ON wardrobe_garments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wardrobe_outfits_user_idx ON wardrobe_outfits (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wardrobe_jobs_user_status_idx ON wardrobe_jobs (user_id, status, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS wardrobe_worker_tokens_hash_idx ON wardrobe_worker_tokens (token_hash);

-- Added later (also applied from ensureWardrobeColumns() in wardrobeDb.ts):
-- claim counter for the stale-job requeue, every path a worker was allowed to
-- write (so account deletion also finds unlinked outputs), and the GLB/preview
-- paths of the mesh twin, garments and baked outfits.
ALTER TABLE wardrobe_jobs ADD COLUMN IF NOT EXISTS attempts SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE wardrobe_jobs ADD COLUMN IF NOT EXISTS uploaded_paths_json JSONB NOT NULL DEFAULT '[]';
ALTER TABLE wardrobe_avatars ADD COLUMN IF NOT EXISTS twin_glb_path TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS glb_path TEXT;
ALTER TABLE wardrobe_garments ADD COLUMN IF NOT EXISTS preview_path TEXT;
ALTER TABLE wardrobe_outfits ADD COLUMN IF NOT EXISTS baked_glb_path TEXT;

-- ---- thought notes ---------------------------------------------------------
-- Personal field notes and their AI-generated 3-perspective topic breakdowns.

CREATE TABLE IF NOT EXISTS thought_notes (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    field TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    analysis_json JSONB,
    analyzed_body_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS thought_notes_user_client_idx ON thought_notes (user_id, client_id);
CREATE INDEX IF NOT EXISTS thought_notes_user_updated_idx ON thought_notes (user_id, updated_at DESC);

-- ---- rework: calendar morning summary and account colours (2027-01) -------
-- Also applied on first use by ensureCalendarMorningTable and
-- ensureMoneyAccountColor in lib/db.ts.

-- The card colour on the accounts pager, "#rrggbb"; NULL is the default.
ALTER TABLE money_accounts ADD COLUMN IF NOT EXISTS color TEXT;

-- One row per account: the morning summary on or off, its local minute, the
-- browser's timezone, and the local day it last went out.
CREATE TABLE IF NOT EXISTS calendar_morning (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    minute INTEGER NOT NULL DEFAULT 450,
    time_zone TEXT NOT NULL DEFAULT 'UTC',
    last_sent_on TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- themes (the Goals tab) ----------------------------------------------------
-- A theme is a roadmap with a colour, a status and the books and videos it is
-- walked with. Null status is active. At most three are active (lib/themes.ts).
-- Also applied by ensureThemeTables() in lib/themesDb.ts.
ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS theme_status TEXT;
ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS theme_color TEXT;
ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;

-- Books, their chapters and videos, in one synced table: kind says which, and
-- a chapter names its book in parent_client_id. Seeded from the plan file;
-- done_at is the only thing the app writes.
CREATE TABLE IF NOT EXISTS theme_items (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    roadmap_client_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    parent_client_id TEXT,
    title TEXT NOT NULL,
    author TEXT,
    url TEXT,
    minutes NUMERIC,
    week INTEGER,
    level_id TEXT,
    step_client_id TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    done_at TIMESTAMPTZ,
    done_on DATE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS theme_items_user_client_idx ON theme_items (user_id, client_id);
CREATE INDEX IF NOT EXISTS theme_items_seq_idx ON theme_items (user_id, seq);

-- The questions a step, book, chapter or video is tested with. Immutable once
-- seeded, like idea_questions: answers point here by client_id.
CREATE TABLE IF NOT EXISTS theme_questions (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    roadmap_client_id TEXT NOT NULL,
    target_kind TEXT NOT NULL,
    target_client_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    stem TEXT NOT NULL,
    options TEXT[] NOT NULL,
    answer_index INTEGER NOT NULL,
    why TEXT,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS theme_questions_user_client_idx ON theme_questions (user_id, client_id);
CREATE INDEX IF NOT EXISTS theme_questions_seq_idx ON theme_questions (user_id, seq);

-- One row per sitting, and one per answer in it. An answer is marked the
-- moment it is given (theme_test_attempts); the sitting is filed from those.
-- An abandoned sitting's attempts are simply never read again.
CREATE TABLE IF NOT EXISTS theme_tests (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    roadmap_client_id TEXT NOT NULL,
    target_kind TEXT NOT NULL,
    target_client_id TEXT NOT NULL,
    test_index INTEGER NOT NULL,
    score INTEGER NOT NULL,
    question_count INTEGER NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS theme_tests_user_client_idx ON theme_tests (user_id, client_id);
CREATE UNIQUE INDEX IF NOT EXISTS theme_tests_target_index_idx ON theme_tests (user_id, target_kind, target_client_id, test_index);
CREATE INDEX IF NOT EXISTS theme_tests_seq_idx ON theme_tests (user_id, seq);

CREATE TABLE IF NOT EXISTS theme_test_answers (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    test_client_id TEXT NOT NULL,
    target_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    test_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS theme_test_answers_idx ON theme_test_answers (user_id, test_client_id, question_client_id);

CREATE TABLE IF NOT EXISTS theme_test_attempts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    review_client_id TEXT NOT NULL,
    target_kind TEXT NOT NULL,
    target_client_id TEXT NOT NULL,
    question_client_id TEXT NOT NULL,
    chosen_index INTEGER NOT NULL,
    correct BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS theme_test_attempts_idx ON theme_test_attempts (user_id, review_client_id, question_client_id);
-- ---- end of themes

-- ---- Claude (MCP) keys -------------------------------------------------------
-- Personal keys for the MCP server at /api/mcp. Only the SHA-256 is kept; the
-- key is shown once. Revoked keys keep their row. Also created at runtime by
-- ensureMcpKeyTable() in lib/mcpKeysDb.ts.

CREATE TABLE IF NOT EXISTS mcp_keys (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    key_hash TEXT NOT NULL,
    hint TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT 'Claude',
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mcp_keys_hash_idx ON mcp_keys (key_hash);
CREATE INDEX IF NOT EXISTS mcp_keys_user_idx ON mcp_keys (user_id, created_at DESC);

-- ---- routines (habits page) ------------------------------------------------
-- Also created on first use by ensureRoutineTables() in lib/routinesDb.ts.
-- A routine's lines are steps, habits or other routines; routine_checks holds a
-- step ticked or a routine done, one row per (target, day), tombstoned on undo.

CREATE TABLE IF NOT EXISTS routines (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    time_of_day TEXT NOT NULL DEFAULT 'any',
    remind_at TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
ALTER TABLE routines ADD COLUMN IF NOT EXISTS tz TEXT;
ALTER TABLE routines ADD COLUMN IF NOT EXISTS last_reminded_on DATE;
CREATE UNIQUE INDEX IF NOT EXISTS routines_user_client_idx ON routines (user_id, client_id);
CREATE INDEX IF NOT EXISTS routines_user_seq_idx ON routines (user_id, seq);

CREATE TABLE IF NOT EXISTS routine_items (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    routine_client_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL,
    title TEXT,
    habit_client_id TEXT,
    child_routine_client_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS routine_items_user_client_idx ON routine_items (user_id, client_id);
CREATE INDEX IF NOT EXISTS routine_items_user_seq_idx ON routine_items (user_id, seq);

CREATE TABLE IF NOT EXISTS routine_checks (
    id SERIAL PRIMARY KEY,
    seq BIGSERIAL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    client_id TEXT NOT NULL,
    target_client_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    local_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS routine_checks_user_target_day_idx ON routine_checks (user_id, target_client_id, local_date);
CREATE INDEX IF NOT EXISTS routine_checks_user_seq_idx ON routine_checks (user_id, seq);
