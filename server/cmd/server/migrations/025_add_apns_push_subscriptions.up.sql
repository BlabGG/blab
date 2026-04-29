ALTER TABLE push_subscriptions ADD COLUMN platform TEXT NOT NULL DEFAULT 'web';
ALTER TABLE push_subscriptions ADD COLUMN device_token TEXT NOT NULL DEFAULT '';
ALTER TABLE push_subscriptions ADD COLUMN apns_environment TEXT NOT NULL DEFAULT '';

CREATE INDEX idx_push_subscriptions_server_platform ON push_subscriptions(server_id, platform);
