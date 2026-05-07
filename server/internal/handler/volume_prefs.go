package handler

import (
	"encoding/json"
	"net/http"

	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	prefs, err := h.store.List(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list volume prefs")
		return
	}

	type volumePrefJSON struct {
		TargetUsername string `json:"targetUsername"`
		Volume         int    `json:"volume"`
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		TargetUsername string `json:"targetUsername"`
		Volume         int    `json:"volume"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.TargetUsername == "" {
		writeError(w, http.StatusBadRequest, "targetUsername is required")
		return
	}
	if req.Volume < 0 || req.Volume > 200 {
		writeError(w, http.StatusBadRequest, "volume must be 0-200")
		return
	}

	if err := h.store.Set(r.Context(), user.ID, req.TargetUsername, req.Volume); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to set volume pref")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
