DROP INDEX idx_push_subscriptions_server_platform ON push_subscriptions;

ALTER TABLE push_subscriptions
  DROP COLUMN apns_environment,
  DROP COLUMN device_token,
  DROP COLUMN platform;
