UPDATE role_seq SET value = 1 WHERE id = 1;

INSERT INTO roles (id, name, color, icon, position, display_separately, mentionable, is_system,
    perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
VALUES ('role_1', 'Super Admin', '#e74c3c', '', 0, 1, 0, 1, 1, 1, 1, 1);

-- Assign to first user: prefer user_1, fall back to lowest-rowid user
INSERT OR IGNORE INTO role_members (role_id, user_id)
SELECT 'role_1', COALESCE(
    (SELECT id FROM users WHERE id = 'user_1'),
    (SELECT id FROM users ORDER BY rowid LIMIT 1)
)
WHERE EXISTS (SELECT 1 FROM users);
