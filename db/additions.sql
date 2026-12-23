-- Tables added after the first version. Runs at every start, so existing databases catch up by themselves.
-- Everyone who has signed in with Google. Signing in alone gives no access to prices.
CREATE TABLE IF NOT EXISTS accounts (
  email TEXT PRIMARY KEY,
  name TEXT,
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS access_requests (
  email TEXT PRIMARY KEY,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'declined')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- PRIVATE: only the admin and the person who wrote it may see an offer.
CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY,
  pair_id INTEGER NOT NULL REFERENCES pairs(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  offer_inr INTEGER NOT NULL CHECK (offer_inr > 0),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'answered')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pair_id, email)
);
-- PRIVATE: general photos, only for people who have signed in. The files are in data/gallery, never in data/media.
CREATE TABLE IF NOT EXISTS gallery (
  id INTEGER PRIMARY KEY,
  file TEXT NOT NULL UNIQUE,
  caption TEXT,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS gallery_likes (
  photo_id INTEGER NOT NULL REFERENCES gallery(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  PRIMARY KEY (photo_id, email)
);
-- The email address is for the admin only. Other visitors see the name the person typed.
CREATE TABLE IF NOT EXISTS gallery_comments (
  id INTEGER PRIMARY KEY,
  photo_id INTEGER NOT NULL REFERENCES gallery(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  reply TEXT,   -- Rony's answer
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
