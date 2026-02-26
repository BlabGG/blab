ALTER TABLE roles ADD COLUMN is_everyone TINYINT NOT NULL DEFAULT 0;

INSERT IGNORE INTO roles (
    name, color, icon, position, display_separately, mentionable,
    is_system, is_everyone,
    perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages,
    created_at
) VALUES (
    'Everyone', '', '', 999, 0, 0,
    1, 1,
    0, 0, 0, 0,
    CURRENT_TIMESTAMP(3)
);
