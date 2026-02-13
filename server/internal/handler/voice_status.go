package handler

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"banter/server/internal/hub"
	authmw "banter/server/internal/middleware"
	"banter/server/internal/store"
)

type VoiceStatusHandler struct {
	globalHub *hub.GlobalHub
	rooms     store.RoomStore
}

func NewVoiceStatusHandler(g *hub.GlobalHub, rooms store.RoomStore) *VoiceStatusHandler {
	return &VoiceStatusHandler{globalHub: g, rooms: rooms}
}

func (h *VoiceStatusHandler) Join(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	if _, err := h.rooms.Get(roomID); err != nil {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	go h.globalHub.Broadcast(hub.Event{
		Type: "voice_participant_joined",
		Payload: map[string]string{
			"roomId":   roomID,
			"identity": user.Username,
		},
	})

	w.WriteHeader(http.StatusNoContent)
}

func (h *VoiceStatusHandler) Leave(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	go h.globalHub.Broadcast(hub.Event{
		Type: "voice_participant_left",
		Payload: map[string]string{
			"roomId":   roomID,
			"identity": user.Username,
		},
	})

	w.WriteHeader(http.StatusNoContent)
}
