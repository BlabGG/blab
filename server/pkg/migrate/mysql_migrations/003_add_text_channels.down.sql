DROP INDEX idx_messages_room_created ON messages;
DROP TABLE IF EXISTS messages;
ALTER TABLE rooms DROP COLUMN type;
