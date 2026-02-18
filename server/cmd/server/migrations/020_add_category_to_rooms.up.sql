ALTER TABLE rooms ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;
UPDATE rooms SET category_id = 'cat_text'  WHERE type = 'text';
UPDATE rooms SET category_id = 'cat_voice' WHERE type = 'voice';
UPDATE rooms SET category_id = 'cat_dm'    WHERE type = 'dm';
