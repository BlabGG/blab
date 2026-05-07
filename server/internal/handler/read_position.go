package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/push"
	"github.com/dlett/blab/server/internal/store"
)

type ReadPositionHandler struct {
	store        store.ReadPositionStore
	roomStore    store.RoomStore
	messageStore store.MessageStore
	convStore    store.ConversationStore
	pushSender   *push.Sender
}

func NewReadPositionHandler(s store.ReadPositionStore, rs store.RoomStore, ms store.MessageStore, cs store.ConversationStore, ps *push.Sender) *ReadPositionHandler {
	return &ReadPositionHandler{store: s, roomStore: rs, messageStore: ms, convStore: cs, pushSender: ps}
}

func (h *ReadPositionHandler) List(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	rooms, err := h.roomStore.List(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list rooms")
		return
	}

	var textRoomIDs []string
	for _, room := range rooms {
		if room.Type == "text" {
			textRoomIDs = append(textRoomIDs, room.ID)
		}
	}

	// Include DM rooms the user belongs to
	dmRooms, err := h.convStore.ListForUser(r.Context(), user.ID)
	if err == nil {
		for _, room := range dmRooms {
			textRoomIDs = append(textRoomIDs, room.ID)
		}
	}

	if len(textRoomIDs) == 0 {
		writeJSON(w, http.StatusOK, []struct{}{})
		return
	}

	positions, err := h.store.List(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list read positions")
		return
	}

	latestIDs, err := h.messageStore.LatestIDs(r.Context(), textRoomIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get latest message IDs")
		return
	}

	posMap := map[string]string{}
	for _, p := range positions {
		posMap[p.RoomID] = p.LastReadMsgID
	}

	type roomUnreadJSON struct {
		RoomID        string `json:"roomId"`
		LastReadMsgID string `json:"lastReadMsgId"`
		LatestMsgID   string `json:"latestMsgId"`
	}

	out := []roomUnreadJSON{}
	for _, roomID := range textRoomIDs {
		latestMsgID, hasMessages := latestIDs[roomID]
		if !hasMessages {
			continue
		}
		out = append(out, roomUnreadJSON{
			RoomID:        roomID,
			LastReadMsgID: posMap[roomID],
			LatestMsgID:   latestMsgID,
		})
	}

	writeJSON(w, http.StatusOK, out)
}

func (h *ReadPositionHandler) MarkRead(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	roomID := chi.URLParam(r, "roomID")

	var req struct {
		LastReadMsgID string `json:"lastReadMsgId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.LastReadMsgID == "" {
		writeError(w, http.StatusBadRequest, "lastReadMsgId is required")
		return
	}

	lastReadSeq, _ := strconv.Atoi(strings.TrimPrefix(req.LastReadMsgID, "msg_"))
	if err := h.store.Set(r.Context(), user.ID, roomID, req.LastReadMsgID, lastReadSeq); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to set read position")
		return
	}
	if h.pushSender != nil {
		go h.pushSender.SendBadgeToUser(context.Background(), user.ID)
	}
	w.WriteHeader(http.StatusNoContent)
}
