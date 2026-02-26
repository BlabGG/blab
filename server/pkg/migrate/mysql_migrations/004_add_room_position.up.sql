ALTER TABLE rooms ADD COLUMN position INT NOT NULL DEFAULT 0;
UPDATE rooms SET position = id;
