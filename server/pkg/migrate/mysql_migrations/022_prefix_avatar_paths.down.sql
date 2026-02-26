UPDATE users SET avatar_path = REPLACE(avatar_path, 'avatars/', '')
WHERE avatar_path LIKE 'avatars/%';
