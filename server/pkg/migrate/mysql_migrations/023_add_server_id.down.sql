-- Reverse server_id changes.

-- Drop server_id indexes.
DROP INDEX idx_users_server_id ON users;
DROP INDEX idx_sessions_server_id ON sessions;
DROP INDEX idx_rooms_server_id ON rooms;
DROP INDEX idx_categories_server_id ON categories;
DROP INDEX idx_messages_server_id ON messages;
DROP INDEX idx_conversation_members_server_id ON conversation_members;
DROP INDEX idx_volume_prefs_server_id ON volume_prefs;
DROP INDEX idx_read_positions_server_id ON read_positions;
DROP INDEX idx_mentions_server_id ON mentions;
DROP INDEX idx_reactions_server_id ON reactions;
DROP INDEX idx_roles_server_id ON roles;
DROP INDEX idx_role_members_server_id ON role_members;
DROP INDEX idx_server_settings_server_id ON server_settings;
DROP INDEX idx_push_subscriptions_server_id ON push_subscriptions;

-- Restore unique constraints.
ALTER TABLE users DROP INDEX uq_users_server_username, ADD UNIQUE INDEX username (username);
ALTER TABLE push_subscriptions DROP INDEX uq_push_subscriptions_server_endpoint, ADD UNIQUE INDEX endpoint (endpoint);

-- server_settings: drop UNIQUE(server_id), restore CHECK(id=1).
ALTER TABLE server_settings DROP INDEX uq_server_settings_server_id;
ALTER TABLE server_settings ADD CONSTRAINT server_settings_chk_1 CHECK (id = 1);

-- Drop server_id columns.
ALTER TABLE users DROP COLUMN server_id;
ALTER TABLE sessions DROP COLUMN server_id;
ALTER TABLE rooms DROP COLUMN server_id;
ALTER TABLE categories DROP COLUMN server_id;
ALTER TABLE messages DROP COLUMN server_id;
ALTER TABLE conversation_members DROP COLUMN server_id;
ALTER TABLE volume_prefs DROP COLUMN server_id;
ALTER TABLE read_positions DROP COLUMN server_id;
ALTER TABLE mentions DROP COLUMN server_id;
ALTER TABLE reactions DROP COLUMN server_id;
ALTER TABLE roles DROP COLUMN server_id;
ALTER TABLE role_members DROP COLUMN server_id;
ALTER TABLE server_settings DROP COLUMN server_id;
ALTER TABLE push_subscriptions DROP COLUMN server_id;
