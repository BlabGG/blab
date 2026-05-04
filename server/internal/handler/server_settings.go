package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
	"github.com/dlett/blab/server/internal/storage"
	"github.com/dlett/blab/server/internal/store"
)

type ServerSettingsHandler struct {
	store     store.ServerSettingsStore
	roles     store.RoleStore
	storage   storage.Storage
	globalHub hub.GlobalBroadcaster
}

func NewServerSettingsHandler(s store.ServerSettingsStore, roles store.RoleStore, storage storage.Storage, g hub.GlobalBroadcaster) *ServerSettingsHandler {
	return &ServerSettingsHandler{store: s, roles: roles, storage: storage, globalHub: g}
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
	if !h.authorizeManage(w, r) {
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

	updated, err := h.store.Get()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get server settings")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "server_settings_updated", Payload: updated})
	writeJSON(w, http.StatusOK, updated)
}

func (h *ServerSettingsHandler) UploadBanner(w http.ResponseWriter, r *http.Request) {
	if !h.authorizeManage(w, r) {
		return
	}

	if err := r.ParseMultipartForm(10 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "file too large (max 10MB)")
		return
	}

	file, header, err := r.FormFile("banner")
	if err != nil {
		writeError(w, http.StatusBadRequest, "missing banner file")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(file)
	if err != nil {
		writeError(w, http.StatusBadRequest, "failed to read banner file")
		return
	}
	if len(data) == 0 {
		writeError(w, http.StatusBadRequest, "empty file")
		return
	}
	if len(data) > 10<<20 {
		writeError(w, http.StatusBadRequest, "file too large (max 10MB)")
		return
	}

	contentType, ext, ok := detectBannerType(data, header.Header.Get("Content-Type"), header.Filename)
	if !ok {
		writeError(w, http.StatusBadRequest, "unsupported image type")
		return
	}

	current, err := h.store.Get()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get server settings")
		return
	}

	key := fmt.Sprintf("server-banners/server_%d%s", time.Now().UnixNano(), ext)
	if err := h.storage.Save(r.Context(), key, data, contentType); err != nil {
		slog.Error("server banner upload: storage save", "error", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	if err := h.store.SetServerBannerPath(key); err != nil {
		_ = h.storage.Delete(r.Context(), key)
		slog.Error("server banner upload: set path", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to update server settings")
		return
	}
	if current.ServerBannerPath != "" {
		_ = h.storage.Delete(r.Context(), current.ServerBannerPath)
	}

	updated, err := h.store.Get()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get server settings")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "server_settings_updated", Payload: updated})
	writeJSON(w, http.StatusOK, updated)
}

func (h *ServerSettingsHandler) DeleteBanner(w http.ResponseWriter, r *http.Request) {
	if !h.authorizeManage(w, r) {
		return
	}

	current, err := h.store.Get()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get server settings")
		return
	}

	if err := h.store.SetServerBannerPath(""); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update server settings")
		return
	}
	if current.ServerBannerPath != "" {
		_ = h.storage.Delete(r.Context(), current.ServerBannerPath)
	}

	updated, err := h.store.Get()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get server settings")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "server_settings_updated", Payload: updated})
	writeJSON(w, http.StatusOK, updated)
}

func (h *ServerSettingsHandler) authorizeManage(w http.ResponseWriter, r *http.Request) bool {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return false
	}
	has, err := h.roles.UserHasPermission(user.ID, "manage_server_settings")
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

func detectBannerType(data []byte, headerType, filename string) (contentType, ext string, ok bool) {
	switch http.DetectContentType(data) {
	case "image/jpeg":
		return "image/jpeg", ".jpg", true
	case "image/png":
		return "image/png", ".png", true
	case "image/gif":
		return "image/gif", ".gif", true
	case "image/webp":
		return "image/webp", ".webp", true
	}
	if len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
		return "image/webp", ".webp", true
	}

	normalizedHeader := strings.ToLower(strings.TrimSpace(strings.Split(headerType, ";")[0]))
	if normalizedHeader == "image/svg+xml" || looksLikeSVG(data) || strings.EqualFold(filepath.Ext(filename), ".svg") {
		if looksLikeSVG(data) {
			return "image/svg+xml", ".svg", true
		}
		return "", "", false
	}

	return "", "", false
}

func looksLikeSVG(data []byte) bool {
	snippet := data[:min(len(data), 1024)]
	if len(snippet) >= 3 && snippet[0] == 0xef && snippet[1] == 0xbb && snippet[2] == 0xbf {
		snippet = snippet[3:]
	}
	for _, b := range snippet {
		if b == 0 || (b < 0x09) || (b > 0x0d && b < 0x20) {
			return false
		}
	}
	text := strings.TrimSpace(strings.ToLower(string(snippet)))
	if strings.HasPrefix(text, "<svg") {
		return true
	}
	if strings.HasPrefix(text, "<?xml") {
		if end := strings.Index(text, "?>"); end >= 0 {
			text = strings.TrimSpace(text[end+2:])
		}
	}
	if strings.HasPrefix(text, "<!doctype") {
		if end := strings.Index(text, ">"); end >= 0 {
			text = strings.TrimSpace(text[end+1:])
		}
	}
	return strings.HasPrefix(text, "<svg")
}
