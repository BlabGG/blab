DELETE FROM roles WHERE id = 'role_everyone';
-- Cannot DROP COLUMN in SQLite; is_everyone DEFAULT 0 is safe to leave
