CREATE TABLE reviewers (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_legal INTEGER NOT NULL DEFAULT 0 CHECK (is_legal IN (0, 1)),
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE suggestions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  is_legal INTEGER NOT NULL CHECK (is_legal IN (0, 1)),
  target_id TEXT NOT NULL,
  target_label TEXT NOT NULL,
  target_url TEXT NOT NULL,
  clause TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  proposal TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  credit_name TEXT NOT NULL DEFAULT '',
  approvals_needed INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'published')),
  created_at TEXT NOT NULL,
  decided_at TEXT,
  published_at TEXT
);
CREATE INDEX suggestions_by_status ON suggestions (status, created_at);

CREATE TABLE reviews (
  suggestion_id TEXT NOT NULL REFERENCES suggestions (id),
  reviewer_id INTEGER NOT NULL REFERENCES reviewers (id),
  verdict TEXT NOT NULL CHECK (verdict IN ('approve', 'reject')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (suggestion_id, reviewer_id)
);
