package handler

import (
	"encoding/json"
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

func (h *VoiceStatusHandler) TrackStatus(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	var req struct {
		Identity        string `json:"identity"`
		IsMuted         bool   `json:"isMuted"`
		IsCameraOn      bool   `json:"isCameraOn"`
		IsScreenSharing bool   `json:"isScreenSharing"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Identity == "" {
		http.Error(w, `{"error":"identity is required"}`, http.StatusBadRequest)
		return
	}

	go h.globalHub.Broadcast(hub.Event{
		Type: "voice_track_status_changed",
		Payload: map[string]interface{}{
			"roomId":          roomID,
			"identity":        req.Identity,
			"isMuted":         req.IsMuted,
			"isCameraOn":      req.IsCameraOn,
			"isScreenSharing": req.IsScreenSharing,
		},
	})

	w.WriteHeader(http.StatusNoContent)
}
