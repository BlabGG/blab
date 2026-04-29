DROP INDEX IF EXISTS idx_push_subscriptions_server_platform;

ALTER TABLE push_subscriptions DROP COLUMN apns_environment;
ALTER TABLE push_subscriptions DROP COLUMN device_token;
ALTER TABLE push_subscriptions DROP COLUMN platform;
