package store

import (
	"database/sql"
	"fmt"
	"strings"
)

type SQLitePushSubscriptionStore struct {
	db *sql.DB
}

func NewSQLitePushSubscriptionStore(db *sql.DB) *SQLitePushSubscriptionStore {
	return &SQLitePushSubscriptionStore{db: db}
}

func (s *SQLitePushSubscriptionStore) Save(userID, endpoint, keyP256dh, keyAuth string) error {
	_, err := s.db.Exec(
		`INSERT INTO push_subscriptions (user_id, endpoint, key_p256dh, key_auth)
		 VALUES (?, ?, ?, ?)
		 ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, key_p256dh = excluded.key_p256dh, key_auth = excluded.key_auth`,
		userID, endpoint, keyP256dh, keyAuth,
	)
	return err
}

func (s *SQLitePushSubscriptionStore) Delete(endpoint string) error {
	_, err := s.db.Exec(`DELETE FROM push_subscriptions WHERE endpoint = ?`, endpoint)
	return err
}

func (s *SQLitePushSubscriptionStore) ListForUser(userID string) ([]PushSubscription, error) {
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

func (s *SQLitePushSubscriptionStore) ListForUsers(userIDs []string) ([]PushSubscription, error) {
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

func scanPushSubscriptions(rows *sql.Rows) ([]PushSubscription, error) {
	var subs []PushSubscription
	for rows.Next() {
		var sub PushSubscription
		if err := rows.Scan(&sub.ID, &sub.UserID, &sub.Endpoint, &sub.KeyP256dh, &sub.KeyAuth); err != nil {
			return nil, err
		}
		subs = append(subs, sub)
	}
	return subs, rows.Err()
}
