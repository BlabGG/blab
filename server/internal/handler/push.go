package handler

import (
	"encoding/json"
	"net/http"
	"strings"

	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
)

type PushHandler struct {
	subscriptions store.PushSubscriptionStore
	vapidPubKey   string
	apnsEnabled   bool
}

func NewPushHandler(subs store.PushSubscriptionStore, vapidPubKey string, apnsEnabled bool) *PushHandler {
	return &PushHandler{subscriptions: subs, vapidPubKey: vapidPubKey, apnsEnabled: apnsEnabled}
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

	if err := h.subscriptions.SaveWeb(r.Context(), user.ID, req.Endpoint, req.Keys.P256dh, req.Keys.Auth); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save subscription")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *PushHandler) RegisterAPNSToken(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.apnsEnabled {
		writeError(w, http.StatusServiceUnavailable, "apns is not configured")
		return
	}

	var req struct {
		Token       string `json:"token"`
		Environment string `json:"environment"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}
	token := strings.ToLower(strings.TrimSpace(req.Token))
	environment := normalizeAPNSEnvironment(req.Environment)
	if token == "" || environment == "" {
		writeError(w, http.StatusBadRequest, "invalid apns token")
		return
	}

	if err := h.subscriptions.SaveAPNS(r.Context(), user.ID, token, environment); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save apns token")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *PushHandler) UnregisterAPNSToken(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		Token       string `json:"token"`
		Environment string `json:"environment"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}
	token := strings.ToLower(strings.TrimSpace(req.Token))
	environment := normalizeAPNSEnvironment(req.Environment)
	if token == "" || environment == "" {
		writeError(w, http.StatusBadRequest, "invalid apns token")
		return
	}

	if err := h.subscriptions.DeleteAPNS(r.Context(), token, environment); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete apns token")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func normalizeAPNSEnvironment(environment string) string {
	switch strings.ToLower(strings.TrimSpace(environment)) {
	case "sandbox", "development":
		return "sandbox"
	case "production", "prod":
		return "production"
	default:
		return ""
	}
}

func (h *PushHandler) Unsubscribe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Endpoint string `json:"endpoint"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Endpoint == "" {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}

	if err := h.subscriptions.Delete(r.Context(), req.Endpoint); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete subscription")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
