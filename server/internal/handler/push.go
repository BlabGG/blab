package handler

import (
	"encoding/json"
	"net/http"

	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
)

type PushHandler struct {
	subscriptions store.PushSubscriptionStore
	vapidPubKey   string
}

func NewPushHandler(subs store.PushSubscriptionStore, vapidPubKey string) *PushHandler {
	return &PushHandler{subscriptions: subs, vapidPubKey: vapidPubKey}
}

func (h *PushHandler) GetVAPIDKey(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"key": h.vapidPubKey})
}

func (h *PushHandler) Subscribe(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		Endpoint string `json:"endpoint"`
		Keys     struct {
			P256dh string `json:"p256dh"`
			Auth   string `json:"auth"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Endpoint == "" {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}

	if err := h.subscriptions.Save(user.ID, req.Endpoint, req.Keys.P256dh, req.Keys.Auth); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save subscription")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *PushHandler) Unsubscribe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Endpoint string `json:"endpoint"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Endpoint == "" {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}

	if err := h.subscriptions.Delete(req.Endpoint); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete subscription")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
