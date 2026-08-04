-- Entries and reviews are append-only (mirrors the phone app: entries are
-- never edited or deleted), so sync is just "insert if the client_id isn't
-- already here" — no conflict resolution needed.

CREATE TABLE IF NOT EXISTS entries (
    id SERIAL PRIMARY KEY,
    client_id TEXT UNIQUE NOT NULL,
    lesson TEXT NOT NULL,
    quote TEXT NOT NULL,
    author TEXT,
    happened TEXT,
    felt TEXT,
    retired BOOLEAN NOT NULL DEFAULT FALSE,
    origin TEXT NOT NULL DEFAULT 'web',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reviews (
    id SERIAL PRIMARY KEY,
    client_id TEXT UNIQUE NOT NULL,
    entry_client_id TEXT NOT NULL REFERENCES entries(client_id),
    appearance_index INTEGER NOT NULL,
    rating INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS entries_created_at_idx ON entries (created_at);
CREATE INDEX IF NOT EXISTS reviews_created_at_idx ON reviews (created_at);
