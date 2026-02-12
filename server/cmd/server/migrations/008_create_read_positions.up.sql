CREATE TABLE IF NOT EXISTS read_positions (
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    room_id          TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    last_read_msg_id TEXT NOT NULL,
    PRIMARY KEY (user_id, room_id)
);
