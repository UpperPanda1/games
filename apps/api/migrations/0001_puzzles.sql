-- The source of truth for puzzles.
CREATE TABLE puzzles (
  pack TEXT NOT NULL,
  no INTEGER NOT NULL,
  day TEXT NOT NULL,
  answer TEXT NOT NULL CHECK (length(answer) = 5),
  older_answer TEXT CHECK (length(older_answer) = 5),
  PRIMARY KEY (pack, no),
  UNIQUE (pack, day)
) WITHOUT ROWID;

-- What visitors download: every answer of a pack in one row, so a visit reads 1 row, not 2,020.
-- Rebuilt from `puzzles` after each change. `enabled` is the switch that withdraws a pack.
CREATE TABLE packs (
  pack TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  version INTEGER NOT NULL,
  answers TEXT NOT NULL
) WITHOUT ROWID;
