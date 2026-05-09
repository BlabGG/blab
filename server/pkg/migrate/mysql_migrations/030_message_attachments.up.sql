CREATE TABLE IF NOT EXISTS message_attachments (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    server_id    BIGINT NOT NULL DEFAULT 1,
    message_id   BIGINT NOT NULL,
    room_id      BIGINT NOT NULL,
    uploader_id  BIGINT NOT NULL,
    file_name    VARCHAR(255) NOT NULL,
    content_type VARCHAR(255) NOT NULL,
    size_bytes   BIGINT NOT NULL,
    kind         VARCHAR(20) NOT NULL,
    storage_key  VARCHAR(1024) NOT NULL,
    created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_message_attachments_message (server_id, message_id),
    INDEX idx_message_attachments_room (server_id, room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
