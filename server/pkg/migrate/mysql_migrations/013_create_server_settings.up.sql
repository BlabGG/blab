CREATE TABLE server_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    server_name VARCHAR(255) NOT NULL DEFAULT 'Blab',
    system_channel_id VARCHAR(255) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO server_settings (id) VALUES (1);
