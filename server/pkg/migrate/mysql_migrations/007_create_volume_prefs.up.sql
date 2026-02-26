CREATE TABLE IF NOT EXISTS volume_prefs (
    user_id         BIGINT NOT NULL,
    target_username VARCHAR(255) NOT NULL,
    volume          INT NOT NULL DEFAULT 100,
    PRIMARY KEY (user_id, target_username),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
