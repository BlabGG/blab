DROP INDEX IF EXISTS idx_mentions_user_room_seq;
ALTER TABLE mentions DROP COLUMN message_seq;
ALTER TABLE read_positions DROP COLUMN last_read_seq;
