-- Add server_id to all tables for shared-database multi-tenancy.
-- DEFAULT 1 ensures existing rows get a valid server_id.

ALTER TABLE users ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE sessions ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE rooms ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE categories ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE messages ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE conversation_members ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE volume_prefs ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE read_positions ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE mentions ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE reactions ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE roles ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE role_members ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE server_settings ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;
ALTER TABLE push_subscriptions ADD COLUMN server_id BIGINT NOT NULL DEFAULT 1;

-- Update unique constraints for multi-tenancy.
ALTER TABLE users DROP INDEX username, ADD UNIQUE INDEX uq_users_server_username (server_id, username);
ALTER TABLE push_subscriptions DROP INDEX endpoint, ADD UNIQUE INDEX uq_push_subscriptions_server_endpoint (server_id, endpoint);

-- server_settings: drop CHECK(id=1), add UNIQUE(server_id) for one row per server.
ALTER TABLE server_settings DROP CHECK server_settings_chk_1;
ALTER TABLE server_settings ADD UNIQUE INDEX uq_server_settings_server_id (server_id);

-- Add server_id indexes on every table.
CREATE INDEX idx_users_server_id ON users(server_id);
CREATE INDEX idx_sessions_server_id ON sessions(server_id);
CREATE INDEX idx_rooms_server_id ON rooms(server_id);
CREATE INDEX idx_categories_server_id ON categories(server_id);
CREATE INDEX idx_messages_server_id ON messages(server_id);
CREATE INDEX idx_conversation_members_server_id ON conversation_members(server_id);
CREATE INDEX idx_volume_prefs_server_id ON volume_prefs(server_id);
CREATE INDEX idx_read_positions_server_id ON read_positions(server_id);
CREATE INDEX idx_mentions_server_id ON mentions(server_id);
CREATE INDEX idx_reactions_server_id ON reactions(server_id);
CREATE INDEX idx_roles_server_id ON roles(server_id);
CREATE INDEX idx_role_members_server_id ON role_members(server_id);
CREATE INDEX idx_server_settings_server_id ON server_settings(server_id);
CREATE INDEX idx_push_subscriptions_server_id ON push_subscriptions(server_id);
