CREATE TABLE read_positions_new (
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    room_id          TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    server_id        INTEGER NOT NULL DEFAULT 1,
    last_read_msg_id TEXT NOT NULL,
    last_read_seq    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (server_id, user_id, room_id)
);

INSERT INTO read_positions_new (user_id, room_id, server_id, last_read_msg_id, last_read_seq)
SELECT user_id, room_id, server_id, last_read_msg_id, last_read_seq
FROM read_positions;

DROP TABLE read_positions;
ALTER TABLE read_positions_new RENAME TO read_positions;
