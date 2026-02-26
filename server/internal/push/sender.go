package push

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"

	"github.com/dlett/blab/server/internal/hub"
	"github.com/dlett/blab/server/internal/store"
)

type Payload struct {
	Type   string `json:"type"`
	Title  string `json:"title"`
	Body   string `json:"body"`
	RoomID string `json:"roomId"`
	Tag    string `json:"tag"`
	URL    string `json:"url"`
}

type Sender struct {
	subscriptions store.PushSubscriptionStore
	globalHub     hub.GlobalBroadcaster
	vapidPubKey   string
	vapidPrivKey  string
	httpClient    *http.Client
}

func NewSender(subs store.PushSubscriptionStore, gh hub.GlobalBroadcaster, pubKey, privKey string) *Sender {
	return &Sender{
		subscriptions: subs,
		globalHub:     gh,
		vapidPubKey:   pubKey,
		vapidPrivKey:  privKey,
		httpClient:    &http.Client{Timeout: 10 * time.Second},
	}
}

func (s *Sender) SendToUsers(userIDs []string, payload Payload) {
	if s.vapidPubKey == "" || s.vapidPrivKey == "" {
		return
	}

	// Always send push — the service worker decides whether to show
	// the notification based on whether the app is focused.
	subs, err := s.subscriptions.ListForUsers(userIDs)
	if err != nil {
		slog.Warn("push: list subscriptions", "error", err)
		return
	}
	if len(subs) == 0 {
		return
	}

	data, err := json.Marshal(payload)
	if err != nil {
		slog.Warn("push: marshal payload", "error", err)
		return
	}

	for _, sub := range subs {
		go func(sub store.PushSubscription) {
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
				slog.Warn("push: send", "endpoint", sub.Endpoint, "error", err)
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusGone || resp.StatusCode == http.StatusNotFound {
				_ = s.subscriptions.Delete(sub.Endpoint)
			}
		}(sub)
	}
}
