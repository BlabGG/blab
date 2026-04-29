package store

import (
	"database/sql"
	"fmt"
	"strings"
)

type pushSubscriptionStore struct{ d *DB }

func NewPushSubscriptionStore(d *DB) PushSubscriptionStore { return &pushSubscriptionStore{d: d} }

func (s *pushSubscriptionStore) SaveWeb(userID, endpoint, keyP256dh, keyAuth string) error {
	query := "INSERT INTO push_subscriptions (server_id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
		s.d.upsert([]string{"endpoint"}, []string{"user_id", "key_p256dh", "key_auth", "platform", "device_token", "apns_environment"})
	_, err := s.d.Exec(query, s.d.ServerID, userID, endpoint, keyP256dh, keyAuth, "web", "", "")
	return err
}

func (s *pushSubscriptionStore) SaveAPNS(userID, token, environment string) error {
	endpoint := apnsEndpoint(token, environment)
	query := "INSERT INTO push_subscriptions (server_id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
		s.d.upsert([]string{"endpoint"}, []string{"user_id", "key_p256dh", "key_auth", "platform", "device_token", "apns_environment"})
	_, err := s.d.Exec(query, s.d.ServerID, userID, endpoint, "", "", "apns", token, environment)
	return err
}

func (s *pushSubscriptionStore) Delete(endpoint string) error {
	filt, args := s.d.serverFilter()
	args = append(args, endpoint)
	_, err := s.d.Exec("DELETE FROM push_subscriptions WHERE "+filt+"endpoint = ?", args...)
	return err
}

func (s *pushSubscriptionStore) DeleteAPNS(token, environment string) error {
	return s.Delete(apnsEndpoint(token, environment))
}

func (s *pushSubscriptionStore) ListForUser(userID string) ([]PushSubscription, error) {
	filt, args := s.d.serverFilter()
	args = append(args, userID)
	rows, err := s.d.Query(
		"SELECT id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment FROM push_subscriptions WHERE "+filt+"user_id = ?",
		args...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubs(rows)
}

func (s *pushSubscriptionStore) ListForUsers(userIDs []string) ([]PushSubscription, error) {
	if len(userIDs) == 0 {
		return nil, nil
	}
	placeholders := make([]string, len(userIDs))
	filt, args := s.d.serverFilter()
	for i, id := range userIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		"SELECT id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment FROM push_subscriptions WHERE %suser_id IN (%s)",
		filt, strings.Join(placeholders, ","),
	)
	rows, err := s.d.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubs(rows)
}

func scanPushSubs(rows *sql.Rows) ([]PushSubscription, error) {
	var subs []PushSubscription
	for rows.Next() {
		var sub PushSubscription
		if err := rows.Scan(&sub.ID, &sub.UserID, &sub.Endpoint, &sub.KeyP256dh, &sub.KeyAuth, &sub.Platform, &sub.DeviceToken, &sub.APNSEnvironment); err != nil {
			return nil, err
		}
		subs = append(subs, sub)
	}
	return subs, rows.Err()
}

func apnsEndpoint(token, environment string) string {
	return "apns:" + environment + ":" + token
}
