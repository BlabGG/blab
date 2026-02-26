CREATE TABLE IF NOT EXISTS push_subscriptions (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id    BIGINT NOT NULL,
    endpoint   VARCHAR(500) NOT NULL UNIQUE,
    key_p256dh VARCHAR(255) NOT NULL,
    key_auth   VARCHAR(255) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE INDEX idx_push_subscriptions_user_id ON push_subscriptions(user_id);
