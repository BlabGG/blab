INSERT INTO roles (name, color, icon, position, display_separately, mentionable, is_system,
    perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
VALUES ('Super Admin', '#e74c3c', '', 0, 1, 0, 1, 1, 1, 1, 1);

INSERT IGNORE INTO role_members (role_id, user_id)
SELECT 1, COALESCE(
    (SELECT id FROM users WHERE id = 1),
    (SELECT id FROM users ORDER BY id LIMIT 1)
)
FROM dual
WHERE EXISTS (SELECT 1 FROM users);
