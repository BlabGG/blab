ALTER TABLE rooms ADD COLUMN category_id BIGINT,
    ADD CONSTRAINT fk_rooms_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL;
UPDATE rooms SET category_id = 1 WHERE type = 'text';
UPDATE rooms SET category_id = 2 WHERE type = 'voice';
UPDATE rooms SET category_id = 3 WHERE type = 'dm';
