package store

import (
	"database/sql"
	"fmt"
	"strings"
)

type MySQLPushSubscriptionStore struct {
	db *sql.DB
}

func NewMySQLPushSubscriptionStore(db *sql.DB) *MySQLPushSubscriptionStore {
	return &MySQLPushSubscriptionStore{db: db}
}

func (s *MySQLPushSubscriptionStore) Save(userID, endpoint, keyP256dh, keyAuth string) error {
	_, err := s.db.Exec(
		`INSERT INTO push_subscriptions (user_id, endpoint, key_p256dh, key_auth)
		 VALUES (?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), key_p256dh = VALUES(key_p256dh), key_auth = VALUES(key_auth)`,
		userID, endpoint, keyP256dh, keyAuth,
	)
	return err
}

func (s *MySQLPushSubscriptionStore) Delete(endpoint string) error {
	_, err := s.db.Exec(`DELETE FROM push_subscriptions WHERE endpoint = ?`, endpoint)
	return err
}

func (s *MySQLPushSubscriptionStore) ListForUser(userID string) ([]PushSubscription, error) {
	rows, err := s.db.Query(
		`SELECT id, user_id, endpoint, key_p256dh, key_auth FROM push_subscriptions WHERE user_id = ?`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubscriptions(rows)
}

func (s *MySQLPushSubscriptionStore) ListForUsers(userIDs []string) ([]PushSubscription, error) {
	if len(userIDs) == 0 {
		return nil, nil
	}
	placeholders := make([]string, len(userIDs))
	args := make([]interface{}, len(userIDs))
	for i, id := range userIDs {
		placeholders[i] = "?"
		args[i] = id
	}
	query := fmt.Sprintf(
		`SELECT id, user_id, endpoint, key_p256dh, key_auth FROM push_subscriptions WHERE user_id IN (%s)`,
		strings.Join(placeholders, ","),
	)
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubscriptions(rows)
}
