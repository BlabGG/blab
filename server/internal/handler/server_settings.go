package handler

import (
	"encoding/json"
	"net/http"

	"banter/server/internal/hub"
	"banter/server/internal/model"
	"banter/server/internal/store"
)

type ServerSettingsHandler struct {
	store     store.ServerSettingsStore
	globalHub *hub.GlobalHub
}

func NewServerSettingsHandler(s store.ServerSettingsStore, g *hub.GlobalHub) *ServerSettingsHandler {
	return &ServerSettingsHandler{store: s, globalHub: g}
}

func (h *ServerSettingsHandler) Get(w http.ResponseWriter, r *http.Request) {
	settings, err := h.store.Get()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get server settings")
		return
	}
	writeJSON(w, http.StatusOK, settings)
}

func (h *ServerSettingsHandler) Update(w http.ResponseWriter, r *http.Request) {
	var req model.ServerSettings
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if req.ServerName == "" {
		writeError(w, http.StatusBadRequest, "serverName is required")
		return
	}

	if err := h.store.Update(&req); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update server settings")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "server_settings_updated", Payload: req})
	writeJSON(w, http.StatusOK, req)
}
