package handler

import (
	"net/http"

	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	counts, err := h.mentions.CountUnreadByRoom(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get mention counts")
		return
	}
	writeJSON(w, http.StatusOK, counts)
}
