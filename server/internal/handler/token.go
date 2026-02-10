package handler

import (
	"encoding/json"
	"net/http"

	"harmony/server/pkg/lkservice"
)

type TokenHandler struct {
	lk *lkservice.Service
}

func NewTokenHandler(lk *lkservice.Service) *TokenHandler {
	return &TokenHandler{lk: lk}
}

func (h *TokenHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RoomName string `json:"roomName"`
		Identity string `json:"identity"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RoomName == "" || req.Identity == "" {
		http.Error(w, `{"error":"roomName and identity are required"}`, http.StatusBadRequest)
		return
	}

	token, err := h.lk.CreateToken(req.RoomName, req.Identity)
	if err != nil {
		http.Error(w, `{"error":"failed to generate token"}`, http.StatusInternalServerError)
		return
	}

	// Build wsUrl from the request origin so it routes through nginx
	wsUrl := h.lk.WSURL()
	if origin := r.Header.Get("Origin"); origin != "" {
		scheme := "wss"
		if r.Header.Get("X-Forwarded-Proto") == "http" {
			scheme = "ws"
		}
		wsUrl = scheme + "://" + r.Host
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"token": token,
		"wsUrl": wsUrl,
	})
}
