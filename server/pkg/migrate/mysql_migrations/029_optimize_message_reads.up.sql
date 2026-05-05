CREATE INDEX idx_messages_server_room_created_id ON messages(server_id, room_id, created_at, id);
CREATE INDEX idx_reactions_server_message_order ON reactions(server_id, message_id, emoji, created_at);
