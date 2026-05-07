package handler

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/dlett/blab/server/internal/hub"
	"github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
)

type AuthHandler struct {
	users          store.UserStore
	sessions       store.SessionStore
	serverSettings store.ServerSettingsStore
	messages       store.MessageStore
	roles          store.RoleStore
	readPositions  store.ReadPositionStore
	rooms          store.RoomStore
	globalHub      hub.GlobalBroadcaster
	chatHub        hub.RoomBroadcaster
}

func NewAuthHandler(users store.UserStore, sessions store.SessionStore, serverSettings store.ServerSettingsStore, messages store.MessageStore, roles store.RoleStore, readPositions store.ReadPositionStore, rooms store.RoomStore, globalHub hub.GlobalBroadcaster, chatHub hub.RoomBroadcaster) *AuthHandler {
	return &AuthHandler{users: users, sessions: sessions, serverSettings: serverSettings, messages: messages, roles: roles, readPositions: readPositions, rooms: rooms, globalHub: globalHub, chatHub: chatHub}
}

func (h *AuthHandler) Signup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username   string `json:"username"`
		Password   string `json:"password"`
		RememberMe bool   `json:"rememberMe"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if len(req.Username) < 1 || len(req.Username) > 32 {
		writeError(w, http.StatusBadRequest, "username must be 1-32 characters")
		return
	}
	if len(req.Password) < 6 {
		writeError(w, http.StatusBadRequest, "password must be at least 6 characters")
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	user, err := h.users.Create(r.Context(), req.Username, string(hash))
	if err != nil {
		if errors.Is(err, store.ErrConflict) {
			writeError(w, http.StatusConflict, "username already taken")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	// Auto-assign Super Admin to first user
	if allUsers, err := h.users.ListAll(r.Context()); err == nil && len(allUsers) == 1 {
		if superAdmin, err := h.roles.GetByName(r.Context(), "Super Admin"); err == nil {
			_ = h.roles.AddMember(r.Context(), superAdmin.ID, user.ID)
		}
	}

	// Hydrate roles
	if roles, err := h.roles.GetRolesForUser(r.Context(), user.ID); err == nil && len(roles) > 0 {
		user.Roles = roles
	}

	token := h.startSession(r.Context(), w, user.ID, req.RememberMe)

	go h.sendWelcomeMessage(user.ID, req.Username)
	go h.initReadPositions(user.ID)

	writeJSON(w, http.StatusCreated, map[string]interface{}{"user": user, "token": token})
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username   string `json:"username"`
		Password   string `json:"password"`
		RememberMe bool   `json:"rememberMe"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	user, passwordHash, err := h.users.GetByUsername(r.Context(), req.Username)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusUnauthorized, "invalid username or password")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(req.Password)); err != nil {
		writeError(w, http.StatusUnauthorized, "invalid username or password")
		return
	}

	// Hydrate roles
	if roles, err := h.roles.GetRolesForUser(r.Context(), user.ID); err == nil && len(roles) > 0 {
		user.Roles = roles
	}

	token := h.startSession(r.Context(), w, user.ID, req.RememberMe)
	writeJSON(w, http.StatusOK, map[string]interface{}{"user": user, "token": token})
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	token := middleware.ExtractToken(r)
	if token != "" {
		_ = h.sessions.DeleteSession(r.Context(), token)
	}

	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) TokenExchange(w http.ResponseWriter, r *http.Request) {
	token := middleware.ExtractToken(r)
	if token == "" {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": token})
}

func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if roles, err := h.roles.GetRolesForUser(r.Context(), user.ID); err == nil && len(roles) > 0 {
		user.Roles = roles
	}
	writeJSON(w, http.StatusOK, user)
}

func (h *AuthHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	limitStr := r.URL.Query().Get("limit")
	offsetStr := r.URL.Query().Get("offset")

	limit := 200 // default cap
	offset := 0
	if limitStr != "" {
		if n, err := strconv.Atoi(limitStr); err == nil && n > 0 && n <= 200 {
			limit = n
		}
	}
	if offsetStr != "" {
		if n, err := strconv.Atoi(offsetStr); err == nil && n >= 0 {
			offset = n
		}
	}

	users, total, err := h.users.ListPaginated(r.Context(), limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	// Batch-load roles for all users
	if len(users) > 0 {
		ids := make([]string, len(users))
		for i, u := range users {
			ids[i] = u.ID
		}
		if rolesMap, err := h.roles.GetRolesForUsers(r.Context(), ids); err == nil {
			for _, u := range users {
				if r, ok := rolesMap[u.ID]; ok {
					u.Roles = r
				}
			}
		}
	}
	w.Header().Set("X-Total-Count", strconv.Itoa(total))
	writeJSON(w, http.StatusOK, users)
}

func (h *AuthHandler) startSession(ctx context.Context, w http.ResponseWriter, userID string, rememberMe bool) string {
	token := generateToken()

	var duration time.Duration
	if rememberMe {
		duration = 30 * 24 * time.Hour
	} else {
		duration = 24 * time.Hour
	}
	expiresAt := time.Now().Add(duration)

	_ = h.sessions.CreateSession(ctx, userID, token, expiresAt)

	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})

	return token
}

func generateToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.URLEncoding.EncodeToString(b)
}

func (h *AuthHandler) sendWelcomeMessage(userID, username string) {
	ctx := context.Background()
	settings, err := h.serverSettings.Get(ctx)
	if err != nil || settings.SystemChannelID == "" {
		return
	}

	content := fmt.Sprintf("Welcome to the server, %s!", username)
	msg, err := h.messages.Create(ctx, settings.SystemChannelID, userID, content)
	if err != nil {
		slog.Warn("send welcome message", "error", err)
		return
	}

	h.chatHub.Broadcast(settings.SystemChannelID, msg)
	h.globalHub.Broadcast(hub.Event{Type: "new_message", Payload: map[string]interface{}{
		"roomId": settings.SystemChannelID,
		"msgId":  msg.ID,
	}})
}

func (h *AuthHandler) initReadPositions(userID string) {
	ctx := context.Background()
	rooms, err := h.rooms.List(ctx)
	if err != nil {
		slog.Warn("init read positions: list rooms", "error", err)
		return
	}

	var textRoomIDs []string
	for _, room := range rooms {
		if room.Type == "text" {
			textRoomIDs = append(textRoomIDs, room.ID)
		}
	}
	if len(textRoomIDs) == 0 {
		return
	}

	latestIDs, err := h.messages.LatestIDs(ctx, textRoomIDs)
	if err != nil {
		slog.Warn("init read positions: get latest IDs", "error", err)
		return
	}

	for roomID, msgID := range latestIDs {
		seq, _ := strconv.Atoi(strings.TrimPrefix(msgID, "msg_"))
		if err := h.readPositions.Set(ctx, userID, roomID, msgID, seq); err != nil {
			slog.Warn("init read positions: set", "roomID", roomID, "error", err)
		}
	}
}

func (h *AuthHandler) UpdateNameplate(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		Nameplate string `json:"nameplate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if err := h.users.SetNameplate(r.Context(), user.ID, req.Nameplate); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update nameplate")
		return
	}

	updated, err := h.users.GetByID(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get updated user")
		return
	}

	// Update user roles for broadcast
	roles, err := h.roles.GetRolesForUser(r.Context(), updated.ID)
	if err == nil {
		updated.Roles = roles
	}

	h.globalHub.Broadcast(hub.Event{
		Type:    "user_updated",
		Payload: updated,
	})

	writeJSON(w, http.StatusOK, updated)
}
