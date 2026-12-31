PRAGMA foreign_keys = ON;
CREATE TABLE accounts (
 id TEXT PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE books (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES accounts(id),
 title TEXT NOT NULL, body TEXT NOT NULL, visibility TEXT NOT NULL CHECK(visibility IN ('private','public')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX books_public ON books(visibility,updated_at DESC);
CREATE INDEX books_owner ON books(owner_id,updated_at DESC);
CREATE TABLE posts (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES accounts(id),
 book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
 parent_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
 body TEXT NOT NULL, created_at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX posts_feed ON posts(book_id,parent_id,created_at DESC);
CREATE TABLE reports (
 reporter_id TEXT NOT NULL REFERENCES accounts(id), post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 created_at INTEGER NOT NULL, PRIMARY KEY(reporter_id,post_id)
);
CREATE TABLE limits (
 bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX limits_expiry ON limits(expires_at);
