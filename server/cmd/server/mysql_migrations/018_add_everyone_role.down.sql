DELETE FROM roles WHERE is_everyone = 1;
ALTER TABLE roles DROP COLUMN is_everyone;
