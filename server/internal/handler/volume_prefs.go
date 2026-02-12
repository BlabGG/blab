package handler

import (
	"encoding/json"
	"net/http"

	authmw "banter/server/internal/middleware"
	"banter/server/internal/store"
)

type VolumePrefsHandler struct {
	store store.VolumePrefsStore
}

func NewVolumePrefsHandler(s store.VolumePrefsStore) *VolumePrefsHandler {
	return &VolumePrefsHandler{store: s}
}

func (h *VolumePrefsHandler) List(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	prefs, err := h.store.List(user.ID)
	if err != nil {
		http.Error(w, `{"error":"failed to list volume prefs"}`, http.StatusInternalServerError)
		return
	}

	type volumePrefJSON struct {
		TargetUsername string `json:"targetUsername"`
		Volume        int    `json:"volume"`
	}
	out := make([]volumePrefJSON, len(prefs))
	for i, p := range prefs {
		out[i] = volumePrefJSON{TargetUsername: p.TargetUsername, Volume: p.Volume}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *VolumePrefsHandler) Set(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	var req struct {
		TargetUsername string `json:"targetUsername"`
		Volume        int    `json:"volume"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid request body"}`, http.StatusBadRequest)
		return
	}
	if req.TargetUsername == "" {
		http.Error(w, `{"error":"targetUsername is required"}`, http.StatusBadRequest)
		return
	}
	if req.Volume < 0 || req.Volume > 200 {
		http.Error(w, `{"error":"volume must be 0-200"}`, http.StatusBadRequest)
		return
	}

	if err := h.store.Set(user.ID, req.TargetUsername, req.Volume); err != nil {
		http.Error(w, `{"error":"failed to set volume pref"}`, http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
