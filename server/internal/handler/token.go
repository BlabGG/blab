package handler

import (
	"encoding/json"
	"net/http"
	"net/url"

	"banter/server/internal/middleware"
	"banter/server/pkg/lkservice"
)

type TokenHandler struct {
	lk *lkservice.Service
}

func NewTokenHandler(lk *lkservice.Service) *TokenHandler {
	return &TokenHandler{lk: lk}
}

func (h *TokenHandler) Create(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	var req struct {
		RoomName string `json:"roomName"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RoomName == "" {
		http.Error(w, `{"error":"roomName is required"}`, http.StatusBadRequest)
		return
	}

	token, err := h.lk.CreateToken(req.RoomName, user.Username)
	if err != nil {
		http.Error(w, `{"error":"failed to generate token"}`, http.StatusInternalServerError)
		return
	}

	wsUrl := h.lk.WSURL()
	if origin := r.Header.Get("Origin"); origin != "" {
		if originURL, err := url.Parse(origin); err == nil {
			if originURL.Scheme == "https" {
				wsUrl = "wss://" + originURL.Host
			} else {
				wsUrl = "ws://" + originURL.Host
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"token": token,
		"wsUrl": wsUrl,
	})
}
