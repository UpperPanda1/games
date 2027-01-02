-- One row for each game of 2048 a signed-in player has started. The server plays the moves again
-- to get the other figures, and keeps the moves only while the game is open.
CREATE TABLE games_2048 (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- 16 hexadecimal letters that every new tile follows from.
  id TEXT NOT NULL,
  -- 0 open, 1 put away by the player, 2 over.
  state INTEGER NOT NULL CHECK (state IN (0, 1, 2)),
  imported INTEGER NOT NULL CHECK (imported IN (0, 1)),
  n INTEGER NOT NULL CHECK (n > 0),
  score INTEGER NOT NULL,
  -- The highest tile, as a power of two: 11 is 2048.
  top INTEGER NOT NULL,
  -- The last move by the clock of the browser, for the order in the statistics.
  played_at INTEGER NOT NULL,
  -- When the server got this copy. Boards go by this time.
  received_at INTEGER NOT NULL,
  -- Rises with every write of one player, so a device can ask for what is new to it.
  rev INTEGER NOT NULL,
  moves TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  CHECK (length(moves) = CASE state WHEN 0 THEN n ELSE 0 END)
) WITHOUT ROWID;
CREATE INDEX games_2048_rev ON games_2048 (user_id, rev);

-- The figures for the leaderboard, counted again when someone looks and `rev` has moved on.
CREATE TABLE tallies_2048 (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  played INTEGER NOT NULL,
  best INTEGER NOT NULL,
  top INTEGER NOT NULL,
  total INTEGER NOT NULL,
  -- The best score of the week that began at `week`, in milliseconds.
  week INTEGER NOT NULL,
  week_best INTEGER NOT NULL,
  counted_at INTEGER NOT NULL
) WITHOUT ROWID;
