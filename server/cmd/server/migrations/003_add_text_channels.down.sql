DROP INDEX IF EXISTS idx_messages_room_created;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS message_seq;
ALTER TABLE rooms DROP COLUMN type;
