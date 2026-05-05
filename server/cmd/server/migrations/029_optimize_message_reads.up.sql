CREATE INDEX IF NOT EXISTS idx_messages_server_room_created ON messages(server_id, room_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reactions_server_message_order ON reactions(server_id, message_id, emoji, created_at);
