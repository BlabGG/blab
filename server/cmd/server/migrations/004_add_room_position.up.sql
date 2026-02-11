ALTER TABLE rooms ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
UPDATE rooms SET position = rowid;
