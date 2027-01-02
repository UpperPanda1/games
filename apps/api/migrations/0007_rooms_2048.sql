-- Games of 2048 in rooms that have no clock, one row for each account that can come back to one.
-- Each room keeps its own rows. The boards themselves are only in the room.
CREATE TABLE open_2048 (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  -- The settings of the room, as JSON.
  config TEXT NOT NULL,
  players INTEGER NOT NULL,
  decided INTEGER NOT NULL CHECK (decided IN (0, 1)),
  -- When the room is gone at the latest, in milliseconds.
  until INTEGER NOT NULL,
  -- Left for good. Kept only to find the room if the account is deleted.
  gone INTEGER NOT NULL CHECK (gone IN (0, 1)),
  PRIMARY KEY (user_id, code)
) WITHOUT ROWID;
CREATE INDEX open_2048_code ON open_2048 (code);

-- Finished games in rooms of 2048. A missing row means none.
CREATE TABLE players_2048 (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  rooms_played INTEGER NOT NULL,
  rooms_won INTEGER NOT NULL
) WITHOUT ROWID;
