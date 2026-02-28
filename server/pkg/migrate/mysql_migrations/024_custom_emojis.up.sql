ALTER TABLE roles ADD COLUMN perm_manage_emojis TINYINT NOT NULL DEFAULT 0;

UPDATE roles
SET perm_manage_emojis = 1
WHERE is_system = 1 AND is_everyone = 0;

CREATE TABLE emojis (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    server_id  BIGINT NOT NULL,
    name       VARCHAR(64) NOT NULL,
    image_path VARCHAR(1024) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uniq_emojis_server_name (server_id, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
