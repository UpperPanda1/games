-- The first four tables belong to Better Auth, which reads and writes them by these names.
CREATE TABLE user (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL,
  image TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);

CREATE TABLE session (
  id TEXT NOT NULL PRIMARY KEY,
  expiresAt DATE NOT NULL,
  token TEXT NOT NULL UNIQUE,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE
);
CREATE INDEX session_userId_idx ON session (userId);

CREATE TABLE account (
  id TEXT NOT NULL PRIMARY KEY,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt DATE,
  refreshTokenExpiresAt DATE,
  scope TEXT,
  password TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
CREATE INDEX account_userId_idx ON account (userId);

CREATE TABLE verification (
  id TEXT NOT NULL PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt DATE NOT NULL,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
CREATE INDEX verification_identifier_idx ON verification (identifier);

-- One row for each game a signed-in player has started.
CREATE TABLE results (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  pack TEXT NOT NULL,
  no INTEGER NOT NULL,
  status TEXT NOT NULL,
  guesses TEXT NOT NULL,
  n INTEGER NOT NULL CHECK (n BETWEEN 1 AND 6),
  hard INTEGER NOT NULL CHECK (hard IN (0, 1)),
  imported INTEGER NOT NULL CHECK (imported IN (0, 1)),
  finished_at INTEGER,
  -- When the server got this copy. Boards go by this time, not by the browser's.
  received_at INTEGER NOT NULL,
  -- Rises with every write of one player, so a device can ask for what is new to it.
  rev INTEGER NOT NULL,
  PRIMARY KEY (user_id, pack, no),
  CHECK ((status = 'playing' AND n < 6 AND finished_at IS NULL)
      OR (status = 'won' AND finished_at IS NOT NULL)
      OR (status = 'lost' AND n = 6 AND finished_at IS NOT NULL))
) WITHOUT ROWID;
CREATE INDEX results_rev ON results (user_id, rev);

-- How often something was asked for in a stretch of time. Rows go after two days.
CREATE TABLE counts (
  what TEXT NOT NULL,
  period INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (what, period)
) WITHOUT ROWID;
