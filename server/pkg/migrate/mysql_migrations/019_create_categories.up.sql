CREATE TABLE IF NOT EXISTS categories (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(255) NOT NULL,
    position    INT NOT NULL DEFAULT 0,
    is_system   TINYINT NOT NULL DEFAULT 0,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO categories (name, position, is_system) VALUES
    ('Text Channels',   0, 0),
    ('Voice Channels',  1, 0),
    ('Direct Messages', 2, 1);
