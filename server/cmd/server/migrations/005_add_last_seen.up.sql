ALTER TABLE users ADD COLUMN last_seen_at DATETIME;
UPDATE users SET last_seen_at = created_at;
