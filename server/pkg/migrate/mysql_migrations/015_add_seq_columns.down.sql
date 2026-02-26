DROP INDEX idx_mentions_user_room_seq ON mentions;
ALTER TABLE mentions DROP COLUMN message_seq;
ALTER TABLE read_positions DROP COLUMN last_read_seq;
