-- Messages from players, read on the owner's page.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY,
  sent_at INTEGER NOT NULL,
  page TEXT NOT NULL,
  text TEXT NOT NULL
);
