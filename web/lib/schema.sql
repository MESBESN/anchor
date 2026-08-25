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
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);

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

ALTER TABLE pending_review ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ;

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
-- week_start is the Monday of the week the goal was placed in, and it is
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
