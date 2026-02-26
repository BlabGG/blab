UPDATE users SET avatar_path = CONCAT('avatars/', avatar_path)
WHERE avatar_path IS NOT NULL AND avatar_path != '' AND avatar_path NOT LIKE 'avatars/%';
