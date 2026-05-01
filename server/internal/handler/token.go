package handler

import (
	"encoding/json"
	"net/http"

	"github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/pkg/lkservice"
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		RoomName string `json:"roomName"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RoomName == "" {
		writeError(w, http.StatusBadRequest, "roomName is required")
		return
	}

	token, err := h.lk.CreateToken(req.RoomName, user.Username)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate token")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"token": token,
		"wsUrl": h.lk.WSURL(),
	})
}
