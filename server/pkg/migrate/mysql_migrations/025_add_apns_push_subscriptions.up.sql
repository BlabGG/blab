ALTER TABLE push_subscriptions
  ADD COLUMN platform VARCHAR(20) NOT NULL DEFAULT 'web',
  ADD COLUMN device_token VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN apns_environment VARCHAR(20) NOT NULL DEFAULT '';

CREATE INDEX idx_push_subscriptions_server_platform ON push_subscriptions(server_id, platform);
