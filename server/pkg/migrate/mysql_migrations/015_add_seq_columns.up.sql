ALTER TABLE mentions ADD COLUMN message_seq BIGINT NOT NULL DEFAULT 0;
ALTER TABLE read_positions ADD COLUMN last_read_seq BIGINT NOT NULL DEFAULT 0;
UPDATE mentions SET message_seq = message_id;
UPDATE read_positions SET last_read_seq = CAST(REPLACE(last_read_msg_id, 'msg_', '') AS UNSIGNED);
CREATE INDEX idx_mentions_user_room_seq ON mentions(user_id, room_id, message_seq);
