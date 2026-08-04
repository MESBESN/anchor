-- Entries and reviews are append-only (mirrors the phone app: entries are
-- never edited or deleted), so sync is just "insert if the client_id isn't
-- already here" — no conflict resolution needed.
--
-- This file is applied with "npm run init-db", which splits it on the
-- semicolon character and runs each statement in order. Every statement
-- must be safe to re-run
-- against a database that already has data in it (CREATE ... IF NOT EXISTS,
-- ALTER ... ADD COLUMN IF NOT EXISTS), since it's also how existing
-- deployments pick up new columns/tables.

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

-- Multi-user: every piece of content belongs to the account that created it.
-- Added as a nullable column (rather than baked into CREATE TABLE above) so
-- this is safe to run against a deployment that already has entries from
-- before accounts existed — see web/README.md for how to claim those rows
-- once you've created your account.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id);

CREATE INDEX IF NOT EXISTS entries_created_at_idx ON entries (created_at);
CREATE INDEX IF NOT EXISTS entries_user_id_idx ON entries (user_id);
CREATE INDEX IF NOT EXISTS reviews_created_at_idx ON reviews (created_at);
CREATE INDEX IF NOT EXISTS reviews_user_id_idx ON reviews (user_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx ON push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS verification_codes_email_idx ON verification_codes (email);
