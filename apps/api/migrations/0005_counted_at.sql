-- When these figures were counted, so that a long record is not counted again every few seconds.
ALTER TABLE tallies ADD COLUMN counted_at INTEGER NOT NULL DEFAULT 0;
