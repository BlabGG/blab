package push

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	webpush "github.com/SherClockHolmes/webpush-go"

	"banter/server/internal/hub"
	"banter/server/internal/store"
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
	globalHub     *hub.GlobalHub
	vapidPubKey   string
	vapidPrivKey  string
}

func NewSender(subs store.PushSubscriptionStore, gh *hub.GlobalHub, pubKey, privKey string) *Sender {
	return &Sender{
		subscriptions: subs,
		globalHub:     gh,
		vapidPubKey:   pubKey,
		vapidPrivKey:  privKey,
	}
}

func (s *Sender) SendToUsers(userIDs []string, payload Payload) {
	if s.vapidPubKey == "" || s.vapidPrivKey == "" {
		return
	}

	// Filter out online users
	var offlineIDs []string
	for _, id := range userIDs {
		if !s.globalHub.IsOnline(id) {
			offlineIDs = append(offlineIDs, id)
		}
	}
	if len(offlineIDs) == 0 {
		return
	}

	subs, err := s.subscriptions.ListForUsers(offlineIDs)
	if err != nil {
		log.Printf("push: list subscriptions: %v", err)
		return
	}
	if len(subs) == 0 {
		return
	}

	data, err := json.Marshal(payload)
	if err != nil {
		log.Printf("push: marshal payload: %v", err)
		return
	}

	var wg sync.WaitGroup
	for _, sub := range subs {
		wg.Add(1)
		go func(sub store.PushSubscription) {
			defer wg.Done()
			resp, err := webpush.SendNotification(data, &webpush.Subscription{
				Endpoint: sub.Endpoint,
				Keys: webpush.Keys{
					P256dh: sub.KeyP256dh,
					Auth:   sub.KeyAuth,
				},
			}, &webpush.Options{
				VAPIDPublicKey:  s.vapidPubKey,
				VAPIDPrivateKey: s.vapidPrivKey,
				Subscriber:      "mailto:admin@banter.chat",
			})
			if err != nil {
				log.Printf("push: send to %s: %v", sub.Endpoint, err)
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusGone || resp.StatusCode == http.StatusNotFound {
				_ = s.subscriptions.Delete(sub.Endpoint)
			}
		}(sub)
	}
	wg.Wait()
}
