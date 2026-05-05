ALTER TABLE read_positions DROP INDEX idx_read_positions_server_id;
ALTER TABLE read_positions ADD INDEX idx_read_positions_user_id (user_id);
ALTER TABLE read_positions DROP PRIMARY KEY, ADD PRIMARY KEY (server_id, user_id, room_id);
