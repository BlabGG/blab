package handler

import (
	"net/http"

	authmw "banter/server/internal/middleware"
	"banter/server/internal/store"
)

type MentionHandler struct {
	mentions store.MentionStore
}

func NewMentionHandler(m store.MentionStore) *MentionHandler {
	return &MentionHandler{mentions: m}
}

func (h *MentionHandler) List(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	counts, err := h.mentions.CountUnreadByRoom(user.ID)
	if err != nil {
		http.Error(w, `{"error":"failed to get mention counts"}`, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, counts)
}
