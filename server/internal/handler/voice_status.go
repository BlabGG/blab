package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/lifecycle"
)

type VoiceStatusHandler struct {
	globalHub hub.GlobalBroadcaster
	rooms     store.RoomStore
	lifecycle *lifecycle.State
}

func NewVoiceStatusHandler(g hub.GlobalBroadcaster, rooms store.RoomStore, states ...*lifecycle.State) *VoiceStatusHandler {
	var state *lifecycle.State
	if len(states) > 0 {
		state = states[0]
	}
	return &VoiceStatusHandler{globalHub: g, rooms: rooms, lifecycle: state}
}

func (h *VoiceStatusHandler) Join(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	if _, err := h.rooms.Get(r.Context(), roomID); err != nil {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if h.lifecycle != nil {
		h.lifecycle.TrackVoiceJoin(roomID, user.Username)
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if h.lifecycle != nil {
		h.lifecycle.TrackVoiceLeave(roomID, user.Username)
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		Identity        string `json:"identity"`
		IsMuted         bool   `json:"isMuted"`
		IsCameraOn      bool   `json:"isCameraOn"`
		IsScreenSharing bool   `json:"isScreenSharing"`
		IsDeafened      bool   `json:"isDeafened"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Identity == "" {
		writeError(w, http.StatusBadRequest, "identity is required")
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
			"isDeafened":      req.IsDeafened,
		},
	})

	w.WriteHeader(http.StatusNoContent)
}
