DELETE FROM role_members WHERE role_id = 'role_1';
DELETE FROM roles WHERE id = 'role_1';
UPDATE role_seq SET value = 0 WHERE id = 1;
