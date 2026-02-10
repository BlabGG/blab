package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"harmony/server/internal/store"
	"harmony/server/pkg/lkservice"
)

type RoomHandler struct {
	store *store.RoomStore
	lk    *lkservice.Service
}

func NewRoomHandler(s *store.RoomStore, lk *lkservice.Service) *RoomHandler {
	return &RoomHandler{store: s, lk: lk}
}

func (h *RoomHandler) List(w http.ResponseWriter, r *http.Request) {
	rooms := h.store.List()
	writeJSON(w, http.StatusOK, rooms)
}

func (h *RoomHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		http.Error(w, `{"error":"name is required"}`, http.StatusBadRequest)
		return
	}

	// Create room in LiveKit
	_, err := h.lk.CreateRoom(r.Context(), req.Name)
	if err != nil {
		http.Error(w, `{"error":"failed to create livekit room"}`, http.StatusInternalServerError)
		return
	}

	room := h.store.Create(req.Name)
	writeJSON(w, http.StatusCreated, room)
}

func (h *RoomHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, ok := h.store.Get(id)
	if !ok {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, ok := h.store.Get(id)
	if !ok {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}

	// Delete from LiveKit
	_ = h.lk.DeleteRoom(r.Context(), room.Name)

	if !h.store.Delete(id) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) ListParticipants(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, ok := h.store.Get(id)
	if !ok {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}

	participants, err := h.lk.ListParticipants(r.Context(), room.Name)
	if err != nil {
		http.Error(w, `{"error":"failed to list participants"}`, http.StatusInternalServerError)
		return
	}

	type participantInfo struct {
		Identity string `json:"identity"`
		SID      string `json:"sid"`
	}
	out := make([]participantInfo, len(participants))
	for i, p := range participants {
		out[i] = participantInfo{Identity: p.Identity, SID: p.Sid}
	}
	writeJSON(w, http.StatusOK, out)
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
