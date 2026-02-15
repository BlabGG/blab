package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/gorilla/websocket"

	"banter/server/internal/hub"
	"banter/server/internal/store"
	"banter/server/pkg/lkservice"

	"github.com/livekit/protocol/livekit"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		return origin == "https://chat.dlett.io" ||
			origin == "http://localhost:5173"
	},
}

type RoomHandler struct {
	store     store.RoomStore
	users     store.UserStore
	lk        *lkservice.Service
	globalHub *hub.GlobalHub
}

func NewRoomHandler(s store.RoomStore, us store.UserStore, lk *lkservice.Service, g *hub.GlobalHub) *RoomHandler {
	return &RoomHandler{store: s, users: us, lk: lk, globalHub: g}
}

func (h *RoomHandler) List(w http.ResponseWriter, r *http.Request) {
	rooms, err := h.store.List()
	if err != nil {
		http.Error(w, `{"error":"failed to list rooms"}`, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, rooms)
}

func (h *RoomHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
		Type string `json:"type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		http.Error(w, `{"error":"name is required"}`, http.StatusBadRequest)
		return
	}

	if req.Type == "" {
		req.Type = "voice"
	}
	if req.Type != "voice" && req.Type != "text" {
		http.Error(w, `{"error":"type must be voice or text"}`, http.StatusBadRequest)
		return
	}

	if req.Type == "voice" {
		if _, err := h.lk.CreateRoom(r.Context(), req.Name); err != nil {
			http.Error(w, `{"error":"failed to create livekit room"}`, http.StatusInternalServerError)
			return
		}
	}

	room, err := h.store.Create(req.Name, req.Type)
	if err != nil {
		http.Error(w, `{"error":"failed to create room"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_created", Payload: room})
	writeJSON(w, http.StatusCreated, room)
}

func (h *RoomHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Update(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	var req struct {
		Name         string `json:"name"`
		AudioQuality string `json:"audioQuality"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		http.Error(w, `{"error":"name is required"}`, http.StatusBadRequest)
		return
	}
	room, err := h.store.Update(id, req.Name, req.AudioQuality)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to update room"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_updated", Payload: room})
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}

	if room.Type == "voice" {
		_ = h.lk.DeleteRoom(r.Context(), room.Name)
	}

	if err := h.store.Delete(id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"failed to delete room"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_deleted", Payload: map[string]string{"roomId": id}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) Reorder(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RoomIDs []string `json:"roomIDs"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.RoomIDs) == 0 {
		http.Error(w, `{"error":"roomIDs is required"}`, http.StatusBadRequest)
		return
	}
	if err := h.store.Reorder(req.RoomIDs); err != nil {
		http.Error(w, `{"error":"failed to reorder rooms"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "rooms_reordered", Payload: map[string]interface{}{"roomIds": req.RoomIDs}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) ListParticipants(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}

	participants, err := h.lk.ListParticipants(r.Context(), room.Name)
	if err != nil {
		http.Error(w, `{"error":"failed to list participants"}`, http.StatusInternalServerError)
		return
	}

	type participantInfo struct {
		Identity        string `json:"identity"`
		SID             string `json:"sid"`
		IsMuted         bool   `json:"isMuted"`
		IsCameraOn      bool   `json:"isCameraOn"`
		IsScreenSharing bool   `json:"isScreenSharing"`
	}
	out := make([]participantInfo, len(participants))
	for i, p := range participants {
		isMuted, isCameraOn, isScreenSharing := extractTrackStatus(p.Tracks)
		out[i] = participantInfo{
			Identity:        p.Identity,
			SID:             p.Sid,
			IsMuted:         isMuted,
			IsCameraOn:      isCameraOn,
			IsScreenSharing: isScreenSharing,
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func extractTrackStatus(tracks []*livekit.TrackInfo) (isMuted, isCameraOn, isScreenSharing bool) {
	isMuted = true // muted by default (no mic track = muted)
	for _, t := range tracks {
		switch t.Source {
		case livekit.TrackSource_MICROPHONE:
			isMuted = t.Muted
		case livekit.TrackSource_CAMERA:
			isCameraOn = !t.Muted
		case livekit.TrackSource_SCREEN_SHARE:
			isScreenSharing = !t.Muted
		}
	}
	return
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
