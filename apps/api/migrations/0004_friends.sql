-- What one player wants with another. Two people are friends when both rows say 'yes'. A 'no'
-- turns down a request for good, and the other one is not told.
CREATE TABLE friends (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('yes', 'no')),
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
) WITHOUT ROWID;
CREATE INDEX friends_friend ON friends (friend_id);

-- What the site itself keeps about a player. A missing row means the defaults.
CREATE TABLE players (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  -- Whether friends see the room this player is in.
  show_rooms INTEGER NOT NULL DEFAULT 1 CHECK (show_rooms IN (0, 1)),
  rooms_played INTEGER NOT NULL DEFAULT 0,
  rooms_won INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

-- The figures for leaderboards, counted from `results` when someone looks. `rev` is the newest
-- revision they include, so a row is out of date as soon as that player's games have moved on.
CREATE TABLE tallies (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  played INTEGER NOT NULL,
  won INTEGER NOT NULL,
  -- A miss adds 7.
  guesses INTEGER NOT NULL,
  -- The most wins in a row.
  streak INTEGER NOT NULL,
  -- Points of the week that began at `week`, in milliseconds.
  week INTEGER NOT NULL,
  points INTEGER NOT NULL
) WITHOUT ROWID;

-- Live rooms with at least one account in them. Each room keeps its own rows, and takes them away
-- when it closes.
CREATE TABLE rooms (
  code TEXT NOT NULL PRIMARY KEY,
  players INTEGER NOT NULL,
  locked INTEGER NOT NULL CHECK (locked IN (0, 1)),
  playing INTEGER NOT NULL CHECK (playing IN (0, 1)),
  changed_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE room_players (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  code TEXT NOT NULL REFERENCES rooms (code) ON DELETE CASCADE,
  PRIMARY KEY (user_id, code)
) WITHOUT ROWID;
CREATE INDEX room_players_code ON room_players (code);
