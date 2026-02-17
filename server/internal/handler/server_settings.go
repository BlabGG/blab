package handler

import (
	"encoding/json"
	"net/http"

	"banter/server/internal/hub"
	authmw "banter/server/internal/middleware"
	"banter/server/internal/model"
	"banter/server/internal/store"
)

type ServerSettingsHandler struct {
	store     store.ServerSettingsStore
	roles     store.RoleStore
	globalHub *hub.GlobalHub
}

func NewServerSettingsHandler(s store.ServerSettingsStore, roles store.RoleStore, g *hub.GlobalHub) *ServerSettingsHandler {
	return &ServerSettingsHandler{store: s, roles: roles, globalHub: g}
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
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	has, err := h.roles.UserHasPermission(user.ID, "manage_server_settings")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if !has {
		writeError(w, http.StatusForbidden, "you do not have permission to do this")
		return
	}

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
