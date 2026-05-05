ALTER TABLE read_positions DROP PRIMARY KEY, ADD PRIMARY KEY (user_id, room_id);
ALTER TABLE read_positions DROP INDEX idx_read_positions_user_id;
CREATE INDEX idx_read_positions_server_id ON read_positions(server_id);
