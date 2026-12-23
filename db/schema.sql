-- A shoe is the design (what visitors browse). A pair is one you own.
-- Two sizes of the same shoe = one shoe, two pairs.
CREATE TABLE shoes (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  nickname TEXT,
  sku TEXT UNIQUE,
  colorway TEXT,
  release_type TEXT CHECK (release_type IN ('gr', 'limited', 'collab')),
  released_on TEXT,
  designers TEXT,
  description TEXT,
  launch_story TEXT,          -- why it launched
  personal_story TEXT,        -- why you bought it
  source_urls TEXT,           -- where the researched facts came from, one per line
  grail_rank INTEGER,         -- 1 to 10 puts it in the holy grails
  model3d TEXT,               -- a true 3D model, <name>.glb in the media folder
  box_main TEXT,              -- optional box colours, else worked out from brand and colorway
  box_lid TEXT,
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1))
);

CREATE TABLE collaborators (
  shoe_id INTEGER NOT NULL REFERENCES shoes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  PRIMARY KEY (shoe_id, name)
);

-- price_inr and extra_fees_inr are PRIVATE: only read them after a login check.
CREATE TABLE pairs (
  id INTEGER PRIMARY KEY,
  shoe_id INTEGER NOT NULL REFERENCES shoes(id) ON DELETE CASCADE,
  size_uk REAL NOT NULL,
  bought_month TEXT NOT NULL, -- YYYY-MM
  bought_from TEXT,           -- NULL = not in the note
  via_forwarder INTEGER NOT NULL DEFAULT 0 CHECK (via_forwarder IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'owned' CHECK (status IN ('owned', 'on_the_way')),
  price_inr INTEGER NOT NULL,
  extra_fees_inr INTEGER,
  fees_pending INTEGER NOT NULL DEFAULT 0 CHECK (fees_pending IN (0, 1))
);
CREATE INDEX pairs_shoe ON pairs(shoe_id);

CREATE TABLE images (
  id INTEGER PRIMARY KEY,
  shoe_id INTEGER NOT NULL REFERENCES shoes(id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  alt TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK (kind IN ('stock', 'own')),
  credit TEXT,                -- page a stock photo came from
  cut INTEGER NOT NULL DEFAULT 0,    -- 1 when a copy without background exists (<file>-c.webp)
  in_box INTEGER NOT NULL DEFAULT 0  -- 1 for the photo chosen to rise out of the box
);

CREATE TABLE upcoming (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  expected TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'wanted' CHECK (status IN ('wanted', 'ordered', 'in_transit'))
);

-- shoe_id NULL = feedback about the site itself
CREATE TABLE comments (
  id INTEGER PRIMARY KEY,
  shoe_id INTEGER REFERENCES shoes(id) ON DELETE CASCADE,
  display_name TEXT,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- visitor = random cookie id, so one like per browser
CREATE TABLE likes (
  shoe_id INTEGER NOT NULL REFERENCES shoes(id) ON DELETE CASCADE,
  visitor TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (shoe_id, visitor)
);

CREATE TABLE members (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin', 'viewer'))
);

CREATE TABLE stories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',   -- blank line = new paragraph
  shoes TEXT NOT NULL DEFAULT '',  -- style codes to show beside it, comma separated
  source_url TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  who TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
  expires_at INTEGER NOT NULL
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
