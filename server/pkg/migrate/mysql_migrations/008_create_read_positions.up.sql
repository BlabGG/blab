CREATE TABLE IF NOT EXISTS read_positions (
    user_id          BIGINT NOT NULL,
    room_id          BIGINT NOT NULL,
    last_read_msg_id VARCHAR(255) NOT NULL,
    PRIMARY KEY (user_id, room_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
