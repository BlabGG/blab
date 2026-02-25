CREATE TABLE server_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    server_name TEXT NOT NULL DEFAULT 'Blab',
    system_channel_id TEXT NOT NULL DEFAULT ''
);

INSERT INTO server_settings (id) VALUES (1);
