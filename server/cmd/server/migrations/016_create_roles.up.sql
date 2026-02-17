CREATE TABLE IF NOT EXISTS role_seq (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO role_seq (id, value) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS roles (
    id                          TEXT PRIMARY KEY,
    name                        TEXT NOT NULL,
    color                       TEXT NOT NULL DEFAULT '',
    icon                        TEXT NOT NULL DEFAULT '',
    position                    INTEGER NOT NULL DEFAULT 0,
    display_separately          INTEGER NOT NULL DEFAULT 0,
    mentionable                 INTEGER NOT NULL DEFAULT 0,
    is_system                   INTEGER NOT NULL DEFAULT 0,
    perm_manage_channels        INTEGER NOT NULL DEFAULT 0,
    perm_manage_server_settings INTEGER NOT NULL DEFAULT 0,
    perm_manage_roles           INTEGER NOT NULL DEFAULT 0,
    perm_manage_messages        INTEGER NOT NULL DEFAULT 0,
    created_at                  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS role_members (
    role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, user_id)
);

CREATE INDEX idx_role_members_user_id ON role_members(user_id);
CREATE INDEX idx_roles_position ON roles(position);
