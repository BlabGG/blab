package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/lkservice"

	"github.com/livekit/protocol/livekit"
)

type RoomHandler struct {
	store     store.RoomStore
	users     store.UserStore
	roles     store.RoleStore
	lk        *lkservice.Service
	globalHub hub.GlobalBroadcaster
}

func NewRoomHandler(s store.RoomStore, us store.UserStore, roles store.RoleStore, lk *lkservice.Service, g hub.GlobalBroadcaster) *RoomHandler {
	return &RoomHandler{store: s, users: us, roles: roles, lk: lk, globalHub: g}
}

func (h *RoomHandler) List(w http.ResponseWriter, r *http.Request) {
	rooms, err := h.store.List(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list rooms")
		return
	}
	writeJSON(w, http.StatusOK, rooms)
}

func (h *RoomHandler) requirePermission(ctx context.Context, w http.ResponseWriter, userID, permission string) bool {
	has, err := h.roles.UserHasPermission(ctx, userID, permission)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return false
	}
	if !has {
		writeError(w, http.StatusForbidden, "you do not have permission to do this")
		return false
	}
	return true
}

func (h *RoomHandler) Create(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	var req struct {
		Name       string `json:"name"`
		Type       string `json:"type"`
		CategoryID string `json:"categoryId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	if req.Type == "" {
		req.Type = "voice"
	}
	if req.Type != "voice" && req.Type != "text" {
		writeError(w, http.StatusBadRequest, "type must be voice or text")
		return
	}

	if req.Type == "voice" {
		if _, err := h.lk.CreateRoom(r.Context(), req.Name); err != nil {
			slog.Error("livekit create room", "name", req.Name, "error", err)
			writeError(w, http.StatusInternalServerError, "failed to create livekit room: "+err.Error())
			return
		}
	}

	room, err := h.store.Create(r.Context(), req.Name, req.Type, req.CategoryID)
	if err != nil {
		slog.Error("store create room", "name", req.Name, "type", req.Type, "error", err)
		writeError(w, http.StatusInternalServerError, "failed to create room: "+err.Error())
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_created", Payload: room})
	writeJSON(w, http.StatusCreated, room)
}

func (h *RoomHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Update(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	id := chi.URLParam(r, "roomID")
	var req struct {
		Name         string `json:"name"`
		AudioQuality string `json:"audioQuality"`
		CategoryID   string `json:"categoryId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}
	room, err := h.store.Update(r.Context(), id, req.Name, req.AudioQuality, req.CategoryID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update room")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_updated", Payload: room})
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}

	if room.Type == "voice" {
		_ = h.lk.DeleteRoom(r.Context(), room.Name)
	}

	if err := h.store.Delete(r.Context(), id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "room not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to delete room")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_deleted", Payload: map[string]string{"roomId": id}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) Reorder(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	var req struct {
		RoomIDs []string `json:"roomIDs"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.RoomIDs) == 0 {
		writeError(w, http.StatusBadRequest, "roomIDs is required")
		return
	}
	if err := h.store.Reorder(r.Context(), req.RoomIDs); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to reorder rooms")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "rooms_reordered", Payload: map[string]interface{}{"roomIds": req.RoomIDs}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) ListParticipants(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}

	participants, err := h.lk.ListParticipants(r.Context(), room.Name)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list participants")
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

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}
