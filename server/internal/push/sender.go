package push

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/golang-jwt/jwt/v5"

	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/observability"
)

type Payload struct {
	Type      string `json:"type"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	RoomID    string `json:"roomId"`
	ServerURL string `json:"serverUrl"`
	Tag       string `json:"tag"`
	URL       string `json:"url"`
}

type APNSConfig struct {
	KeyID       string
	TeamID      string
	BundleID    string
	PrivateKey  string
	Environment string
}

func (c APNSConfig) Enabled() bool {
	return c.KeyID != "" && c.TeamID != "" && c.BundleID != "" && c.PrivateKey != ""
}

type Sender struct {
	subscriptions store.PushSubscriptionStore
	rooms         store.RoomStore
	messages      store.MessageStore
	readPositions store.ReadPositionStore
	mentions      store.MentionStore
	conversations store.ConversationStore
	vapidPubKey   string
	vapidPrivKey  string
	apnsConfig    APNSConfig
	apnsKey       *ecdsa.PrivateKey
	apnsTokenMu   sync.Mutex
	apnsToken     string
	apnsTokenIAT  time.Time
	httpClient    *http.Client
}

func NewSender(
	subs store.PushSubscriptionStore,
	rooms store.RoomStore,
	messages store.MessageStore,
	readPositions store.ReadPositionStore,
	mentions store.MentionStore,
	conversations store.ConversationStore,
	pubKey string,
	privKey string,
	apnsConfig APNSConfig,
) *Sender {
	s := &Sender{
		subscriptions: subs,
		rooms:         rooms,
		messages:      messages,
		readPositions: readPositions,
		mentions:      mentions,
		conversations: conversations,
		vapidPubKey:   pubKey,
		vapidPrivKey:  privKey,
		apnsConfig:    normalizeAPNSConfig(apnsConfig),
		httpClient:    observability.HTTPClient(10 * time.Second),
	}
	if s.apnsConfig.Enabled() {
		key, err := parseAPNSPrivateKey(s.apnsConfig.PrivateKey)
		if err != nil {
			slog.Warn("push: invalid apns private key", "error", err)
		} else {
			s.apnsKey = key
		}
	}
	return s
}

func (s *Sender) SendToUsers(ctx context.Context, userIDs []string, payload Payload) {
	subs, err := s.subscriptions.ListForUsers(ctx, userIDs)
	if err != nil {
		slog.Warn("push: list subscriptions", "error", err)
		return
	}
	if len(subs) == 0 {
		return
	}

	webData, err := json.Marshal(payload)
	if err != nil {
		slog.Warn("push: marshal payload", "error", err)
		return
	}

	badgeByUser := map[string]int{}
	for _, sub := range subs {
		switch sub.Platform {
		case "", "web":
			if s.vapidPubKey == "" || s.vapidPrivKey == "" {
				continue
			}
			go s.sendWebPush(sub, webData)
		case "apns":
			if !s.apnsConfig.Enabled() || s.apnsKey == nil || sub.DeviceToken == "" {
				continue
			}
			badge, ok := badgeByUser[sub.UserID]
			if !ok {
				badge = s.BadgeCountForUser(ctx, sub.UserID)
				badgeByUser[sub.UserID] = badge
			}
			go s.sendAPNS(sub, payload, badge)
		}
	}
}

func (s *Sender) SendBadgeToUser(ctx context.Context, userID string) {
	subs, err := s.subscriptions.ListForUser(ctx, userID)
	if err != nil {
		slog.Warn("push: list subscriptions for badge update", "error", err)
		return
	}
	if len(subs) == 0 || !s.apnsConfig.Enabled() || s.apnsKey == nil {
		return
	}

	badge := s.BadgeCountForUser(ctx, userID)
	for _, sub := range subs {
		if sub.Platform == "apns" && sub.DeviceToken != "" {
			go s.sendAPNS(sub, Payload{Type: "badge"}, badge)
		}
	}
}

func (s *Sender) BadgeCountForUser(ctx context.Context, userID string) int {
	mentionCounts, err := s.mentions.CountUnreadByRoom(ctx, userID)
	if err == nil {
		total := 0
		for _, count := range mentionCounts {
			total += count
		}
		if total > 0 {
			return total
		}
	} else {
		slog.Warn("push: count unread mentions", "user_id", userID, "error", err)
	}

	hasUnread, err := s.hasUnread(ctx, userID)
	if err != nil {
		slog.Warn("push: count unread rooms", "user_id", userID, "error", err)
		return 0
	}
	if hasUnread {
		return 1
	}
	return 0
}

func (s *Sender) hasUnread(ctx context.Context, userID string) (bool, error) {
	rooms, err := s.rooms.List(ctx)
	if err != nil {
		return false, err
	}
	var roomIDs []string
	for _, room := range rooms {
		if room.Type == "text" {
			roomIDs = append(roomIDs, room.ID)
		}
	}
	dmRooms, err := s.conversations.ListForUser(ctx, userID)
	if err != nil {
		return false, err
	}
	for _, room := range dmRooms {
		roomIDs = append(roomIDs, room.ID)
	}
	if len(roomIDs) == 0 {
		return false, nil
	}

	positions, err := s.readPositions.List(ctx, userID)
	if err != nil {
		return false, err
	}
	latestIDs, err := s.messages.LatestIDs(ctx, roomIDs)
	if err != nil {
		return false, err
	}
	lastReadByRoom := map[string]string{}
	for _, position := range positions {
		lastReadByRoom[position.RoomID] = position.LastReadMsgID
	}
	for _, roomID := range roomIDs {
		latestID := latestIDs[roomID]
		if latestID == "" {
			continue
		}
		lastReadID := lastReadByRoom[roomID]
		if lastReadID == "" || messageSequence(latestID) > messageSequence(lastReadID) {
			return true, nil
		}
	}
	return false, nil
}

func (s *Sender) sendWebPush(sub store.PushSubscription, data []byte) {
	resp, err := webpush.SendNotification(data, &webpush.Subscription{
		Endpoint: sub.Endpoint,
		Keys: webpush.Keys{
			P256dh: sub.KeyP256dh,
			Auth:   sub.KeyAuth,
		},
	}, &webpush.Options{
		VAPIDPublicKey:  s.vapidPubKey,
		VAPIDPrivateKey: s.vapidPrivKey,
		Subscriber:      "mailto:support@blab.gg",
		HTTPClient:      s.httpClient,
	})
	if err != nil {
		slog.Warn("push: send web", "endpoint", sub.Endpoint, "error", err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusGone || resp.StatusCode == http.StatusNotFound {
		_ = s.subscriptions.Delete(context.Background(), sub.Endpoint)
	}
}

func (s *Sender) sendAPNS(sub store.PushSubscription, payload Payload, badge int) {
	token, err := s.apnsAuthToken()
	if err != nil {
		slog.Warn("push: apns auth token", "error", err)
		return
	}
	data, err := json.Marshal(apnsPayloadFor(payload, badge))
	if err != nil {
		slog.Warn("push: marshal apns payload", "error", err)
		return
	}

	req, err := http.NewRequest(http.MethodPost, s.apnsEndpoint(sub.APNSEnvironment)+"/3/device/"+url.PathEscape(sub.DeviceToken), bytes.NewReader(data))
	if err != nil {
		slog.Warn("push: build apns request", "error", err)
		return
	}
	req.Header.Set("authorization", "bearer "+token)
	req.Header.Set("apns-topic", s.apnsConfig.BundleID)
	req.Header.Set("apns-push-type", "alert")
	req.Header.Set("apns-priority", "10")
	req.Header.Set("content-type", "application/json")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		slog.Warn("push: send apns", "error", err)
		return
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	reason := apnsErrorReason(body)
	if resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusGone {
		_ = s.subscriptions.DeleteAPNS(context.Background(), sub.DeviceToken, sub.APNSEnvironment)
	}
	if reason == "ExpiredProviderToken" || reason == "InvalidProviderToken" {
		s.invalidateAPNSToken()
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		slog.Warn("push: apns non-success", "status", resp.StatusCode, "reason", reason, "apns_id", resp.Header.Get("apns-id"))
	}
}

func (s *Sender) apnsEndpoint(environment string) string {
	if environment == "sandbox" || (environment == "" && s.apnsConfig.Environment == "sandbox") {
		return "https://api.sandbox.push.apple.com"
	}
	return "https://api.push.apple.com"
}

func (s *Sender) apnsAuthToken() (string, error) {
	if s.apnsKey == nil {
		return "", errors.New("apns private key is not configured")
	}
	s.apnsTokenMu.Lock()
	defer s.apnsTokenMu.Unlock()

	if s.apnsToken != "" && time.Since(s.apnsTokenIAT) < 50*time.Minute {
		return s.apnsToken, nil
	}

	now := time.Now()
	claims := jwt.MapClaims{
		"iss": s.apnsConfig.TeamID,
		"iat": now.Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodES256, claims)
	token.Header["kid"] = s.apnsConfig.KeyID
	signed, err := token.SignedString(s.apnsKey)
	if err != nil {
		return "", err
	}
	s.apnsToken = signed
	s.apnsTokenIAT = now
	return signed, nil
}

func (s *Sender) invalidateAPNSToken() {
	s.apnsTokenMu.Lock()
	defer s.apnsTokenMu.Unlock()
	s.apnsToken = ""
	s.apnsTokenIAT = time.Time{}
}

type apnsAlert struct {
	Title string `json:"title,omitempty"`
	Body  string `json:"body,omitempty"`
}

type apnsAPS struct {
	Alert *apnsAlert `json:"alert,omitempty"`
	Badge int        `json:"badge"`
	Sound string     `json:"sound,omitempty"`
}

type apnsPayload struct {
	APS       apnsAPS `json:"aps"`
	Type      string  `json:"type,omitempty"`
	RoomID    string  `json:"roomId,omitempty"`
	ServerURL string  `json:"serverUrl,omitempty"`
	Tag       string  `json:"tag,omitempty"`
	URL       string  `json:"url,omitempty"`
}

func apnsPayloadFor(payload Payload, badge int) apnsPayload {
	out := apnsPayload{
		APS:       apnsAPS{Badge: badge},
		Type:      payload.Type,
		RoomID:    payload.RoomID,
		ServerURL: payload.ServerURL,
		Tag:       payload.Tag,
		URL:       payload.URL,
	}
	if payload.Title != "" || payload.Body != "" {
		out.APS.Alert = &apnsAlert{Title: payload.Title, Body: payload.Body}
		out.APS.Sound = "default"
	}
	return out
}

func apnsErrorReason(body []byte) string {
	var payload struct {
		Reason string `json:"reason"`
	}
	if err := json.Unmarshal(body, &payload); err == nil && payload.Reason != "" {
		return payload.Reason
	}
	return strings.TrimSpace(string(body))
}

func parseAPNSPrivateKey(raw string) (*ecdsa.PrivateKey, error) {
	raw = strings.TrimSpace(strings.ReplaceAll(raw, `\n`, "\n"))
	block, _ := pem.Decode([]byte(raw))
	if block == nil {
		return nil, errors.New("missing pem block")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("parse pkcs8 key: %w", err)
	}
	key, ok := parsed.(*ecdsa.PrivateKey)
	if !ok {
		return nil, errors.New("apns key is not ecdsa")
	}
	return key, nil
}

func normalizeAPNSConfig(config APNSConfig) APNSConfig {
	config.Environment = strings.ToLower(strings.TrimSpace(config.Environment))
	if config.Environment != "sandbox" && config.Environment != "production" {
		config.Environment = "production"
	}
	return config
}

func messageSequence(id string) int {
	if id == "" {
		return 0
	}
	if id, ok := strings.CutPrefix(id, "msg_"); ok {
		seq, _ := strconv.Atoi(id)
		return seq
	}
	if idx := strings.LastIndex(id, "_"); idx >= 0 {
		id = id[idx+1:]
	}
	seq, _ := strconv.Atoi(id)
	return seq
}
