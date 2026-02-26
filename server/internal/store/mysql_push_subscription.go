package store

import (
	"database/sql"
	"fmt"
	"strings"
)

type MySQLPushSubscriptionStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLPushSubscriptionStore(db *sql.DB, serverID int64) *MySQLPushSubscriptionStore {
	return &MySQLPushSubscriptionStore{db: db, serverID: serverID}
}

func (s *MySQLPushSubscriptionStore) Save(userID, endpoint, keyP256dh, keyAuth string) error {
	_, err := s.db.Exec(
		`INSERT INTO push_subscriptions (server_id, user_id, endpoint, key_p256dh, key_auth)
		 VALUES (?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), key_p256dh = VALUES(key_p256dh), key_auth = VALUES(key_auth)`,
		s.serverID, userID, endpoint, keyP256dh, keyAuth,
	)
	return err
}

func (s *MySQLPushSubscriptionStore) Delete(endpoint string) error {
	_, err := s.db.Exec(`DELETE FROM push_subscriptions WHERE server_id = ? AND endpoint = ?`, s.serverID, endpoint)
	return err
}

func (s *MySQLPushSubscriptionStore) ListForUser(userID string) ([]PushSubscription, error) {
	rows, err := s.db.Query(
		`SELECT id, user_id, endpoint, key_p256dh, key_auth FROM push_subscriptions WHERE server_id = ? AND user_id = ?`,
		s.serverID, userID,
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
	args := make([]interface{}, 0, len(userIDs)+1)
	args = append(args, s.serverID)
	for i, id := range userIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		`SELECT id, user_id, endpoint, key_p256dh, key_auth FROM push_subscriptions WHERE server_id = ? AND user_id IN (%s)`,
		strings.Join(placeholders, ","),
	)
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubscriptions(rows)
}
