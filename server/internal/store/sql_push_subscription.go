package store

import (
	"context"
	"fmt"
	"strings"
)

type pushSubscriptionStore struct{ d *DB }

func NewPushSubscriptionStore(d *DB) PushSubscriptionStore { return &pushSubscriptionStore{d: d} }

func (s *pushSubscriptionStore) SaveWeb(ctx context.Context, userID, endpoint, keyP256dh, keyAuth string) error {
	query := "INSERT INTO push_subscriptions (server_id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
		s.d.upsert([]string{"endpoint"}, []string{"user_id", "key_p256dh", "key_auth", "platform", "device_token", "apns_environment"})
	_, err := s.d.ExecContext(ctx, query, s.d.ServerID, userID, endpoint, keyP256dh, keyAuth, "web", "", "")
	return err
}

func (s *pushSubscriptionStore) SaveAPNS(ctx context.Context, userID, token, environment string) error {
	endpoint := apnsEndpoint(token, environment)
	query := "INSERT INTO push_subscriptions (server_id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
		s.d.upsert([]string{"endpoint"}, []string{"user_id", "key_p256dh", "key_auth", "platform", "device_token", "apns_environment"})
	_, err := s.d.ExecContext(ctx, query, s.d.ServerID, userID, endpoint, "", "", "apns", token, environment)
	return err
}

func (s *pushSubscriptionStore) Delete(ctx context.Context, endpoint string) error {
	filt, args := s.d.serverFilter()
	args = append(args, endpoint)
	_, err := s.d.ExecContext(ctx, "DELETE FROM push_subscriptions WHERE "+filt+"endpoint = ?", args...)
	return err
}

func (s *pushSubscriptionStore) DeleteAPNS(ctx context.Context, token, environment string) error {
	return s.Delete(ctx, apnsEndpoint(token, environment))
}

func (s *pushSubscriptionStore) ListForUser(ctx context.Context, userID string) ([]PushSubscription, error) {
	filt, args := s.d.serverFilter()
	args = append(args, userID)
	rows, err := s.d.QueryContext(ctx,
		"SELECT id, user_id, endpoint, key_p256dh, key_auth, platform, device_token, apns_environment FROM push_subscriptions WHERE "+filt+"user_id = ?",
		args...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubs(rows)
}

func (s *pushSubscriptionStore) ListForUsers(ctx context.Context, userIDs []string) ([]PushSubscription, error) {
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
	rows, err := s.d.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanPushSubs(rows)
}

type rowScanner interface {
	Next() bool
	Scan(dest ...interface{}) error
	Err() error
}

func scanPushSubs(rows rowScanner) ([]PushSubscription, error) {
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
