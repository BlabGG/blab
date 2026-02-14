package handler

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"golang.org/x/crypto/bcrypt"

	"banter/server/internal/hub"
	"banter/server/internal/middleware"
	"banter/server/internal/store"
)

type AuthHandler struct {
	users          store.UserStore
	serverSettings store.ServerSettingsStore
	messages       store.MessageStore
	globalHub      *hub.GlobalHub
	chatHub        *hub.Hub
}

func NewAuthHandler(users store.UserStore, serverSettings store.ServerSettingsStore, messages store.MessageStore, globalHub *hub.GlobalHub, chatHub *hub.Hub) *AuthHandler {
	return &AuthHandler{users: users, serverSettings: serverSettings, messages: messages, globalHub: globalHub, chatHub: chatHub}
}

func (h *AuthHandler) Signup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username   string `json:"username"`
		Password   string `json:"password"`
		RememberMe bool   `json:"rememberMe"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid request body"}`, http.StatusBadRequest)
		return
	}

	if len(req.Username) < 1 || len(req.Username) > 32 {
		http.Error(w, `{"error":"username must be 1-32 characters"}`, http.StatusBadRequest)
		return
	}
	if len(req.Password) < 6 {
		http.Error(w, `{"error":"password must be at least 6 characters"}`, http.StatusBadRequest)
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	user, err := h.users.Create(req.Username, string(hash))
	if err != nil {
		if errors.Is(err, store.ErrConflict) {
			http.Error(w, `{"error":"username already taken"}`, http.StatusConflict)
			return
		}
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	h.startSession(w, user.ID, req.RememberMe)

	go h.sendWelcomeMessage(user.ID, req.Username)

	writeJSON(w, http.StatusCreated, user)
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username   string `json:"username"`
		Password   string `json:"password"`
		RememberMe bool   `json:"rememberMe"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid request body"}`, http.StatusBadRequest)
		return
	}

	user, passwordHash, err := h.users.GetByUsername(req.Username)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"invalid username or password"}`, http.StatusUnauthorized)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(req.Password)); err != nil {
		http.Error(w, `{"error":"invalid username or password"}`, http.StatusUnauthorized)
		return
	}

	h.startSession(w, user.ID, req.RememberMe)
	writeJSON(w, http.StatusOK, user)
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie("session")
	if err == nil {
		_ = h.users.DeleteSession(cookie.Value)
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

func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}
	writeJSON(w, http.StatusOK, user)
}

func (h *AuthHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.users.ListAll()
	if err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, users)
}

func (h *AuthHandler) startSession(w http.ResponseWriter, userID string, rememberMe bool) {
	token := generateToken()

	var duration time.Duration
	if rememberMe {
		duration = 30 * 24 * time.Hour
	} else {
		duration = 24 * time.Hour
	}
	expiresAt := time.Now().Add(duration)

	_ = h.users.CreateSession(userID, token, expiresAt)

	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
}

func generateToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.URLEncoding.EncodeToString(b)
}

func (h *AuthHandler) sendWelcomeMessage(userID, username string) {
	settings, err := h.serverSettings.Get()
	if err != nil || settings.SystemChannelID == "" {
		return
	}

	content := fmt.Sprintf("Welcome to the server, %s!", username)
	msg, err := h.messages.Create(settings.SystemChannelID, userID, content)
	if err != nil {
		log.Printf("send welcome message: %v", err)
		return
	}

	h.chatHub.Broadcast(settings.SystemChannelID, msg)
	h.globalHub.Broadcast(hub.Event{Type: "new_message", Payload: map[string]interface{}{
		"roomId": settings.SystemChannelID,
		"msgId":  msg.ID,
	}})
}
