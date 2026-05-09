package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
	"github.com/dlett/blab/server/internal/push"
	"github.com/dlett/blab/server/internal/storage"
	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/lifecycle"
)

const (
	// messagesPageSize is the maximum number of messages returned per page.
	messagesPageSize = 50

	// mentionPreviewMaxLen is the maximum characters for a message preview
	// included in mention notifications and global events.
	mentionPreviewMaxLen = 100

	// messageContentMaxLen is the maximum allowed length for message content.
	messageContentMaxLen = 2000
)

func extractMsgSeq(id string) int {
	n, _ := strconv.Atoi(strings.TrimPrefix(id, "msg_"))
	return n
}

var mentionRegex = regexp.MustCompile(`@(\w+)`)

type MessageHandler struct {
	rooms         store.RoomStore
	messages      store.MessageStore
	users         store.UserStore
	mentions      store.MentionStore
	reactions     store.ReactionStore
	conversations store.ConversationStore
	roles         store.RoleStore
	storage       storage.Storage
	hub           hub.RoomBroadcaster
	globalHub     hub.GlobalBroadcaster
	pushSender    *push.Sender
	serverURL     string
	lifecycle     *lifecycle.State
}

func NewMessageHandler(rs store.RoomStore, m store.MessageStore, us store.UserStore, ms store.MentionStore, reactS store.ReactionStore, cs store.ConversationStore, roles store.RoleStore, storage storage.Storage, h hub.RoomBroadcaster, g hub.GlobalBroadcaster, ps *push.Sender, serverURL string, states ...*lifecycle.State) *MessageHandler {
	var state *lifecycle.State
	if len(states) > 0 {
		state = states[0]
	}
	return &MessageHandler{rooms: rs, messages: m, users: us, mentions: ms, reactions: reactS, conversations: cs, roles: roles, storage: storage, hub: h, globalHub: g, pushSender: ps, serverURL: strings.TrimRight(serverURL, "/"), lifecycle: state}
}

func (h *MessageHandler) ListMessages(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	room, err := h.rooms.Get(r.Context(), roomID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}
	if room.Type != "text" && room.Type != "dm" {
		writeError(w, http.StatusBadRequest, "not a text channel")
		return
	}
	if room.Type == "dm" {
		user := authmw.UserFromContext(r.Context())
		if user == nil {
			writeError(w, http.StatusUnauthorized, "not authenticated")
			return
		}
		if ok, _ := h.conversations.IsMember(r.Context(), room.ID, user.ID); !ok {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}

	before := r.URL.Query().Get("before")
	messages, err := h.messages.List(r.Context(), roomID, before, messagesPageSize)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list messages")
		return
	}

	if len(messages) > 0 {
		msgIDs := make([]string, len(messages))
		for i, m := range messages {
			msgIDs[i] = m.ID
		}
		reactionMap, err := h.reactions.ListForMessages(r.Context(), msgIDs)
		if err != nil {
			slog.Warn("list reactions", "error", err)
		} else {
			for _, m := range messages {
				if r, ok := reactionMap[m.ID]; ok {
					m.Reactions = r
				}
			}
		}
	}

	writeJSON(w, http.StatusOK, messages)
}

func (h *MessageHandler) SendMessage(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	room, err := h.rooms.Get(r.Context(), roomID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}
	if room.Type != "text" && room.Type != "dm" {
		writeError(w, http.StatusBadRequest, "not a text channel")
		return
	}
	if room.Type == "dm" {
		user := authmw.UserFromContext(r.Context())
		if user == nil {
			writeError(w, http.StatusUnauthorized, "not authenticated")
			return
		}
		if ok, _ := h.conversations.IsMember(r.Context(), room.ID, user.ID); !ok {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	payload, ok := h.parseSendMessagePayload(w, r, roomID, user.ID)
	if !ok {
		return
	}

	msg, err := h.messages.CreateWithAttachments(r.Context(), roomID, user.ID, payload.Content, payload.Attachments)
	if err != nil {
		h.deleteSavedAttachmentKeys(context.Background(), payload.StorageKeys)
		writeError(w, http.StatusInternalServerError, "failed to send message")
		return
	}

	// Broadcast to room immediately (no mention data needed for room WS).
	go h.hub.Broadcast(roomID, msg)

	// Process mentions, global broadcast, and push notifications in the background
	// to keep the HTTP response fast.
	go h.processMessageBackground(msg, payload.Content, roomID, room, user)

	writeJSON(w, http.StatusCreated, msg)
}

// processMessageBackground resolves @user and @role mentions, sends the global
// event broadcast (with mention data), and dispatches push notifications. It
// runs outside the HTTP request path so the client gets a fast response.
func (h *MessageHandler) processMessageBackground(msg *model.Message, content, roomID string, room *model.Room, user *model.User) {
	ctx := context.Background()
	var mentionedUserIDs []string
	matches := mentionRegex.FindAllStringSubmatch(content, -1)
	if len(matches) > 0 {
		msgSeq := extractMsgSeq(msg.ID)
		seen := make(map[string]bool)
		for _, m := range matches {
			username := m[1]
			if seen[username] {
				continue
			}
			seen[username] = true
			mentioned, _, err := h.users.GetByUsername(ctx, username)
			if err != nil {
				continue
			}
			if err := h.mentions.Create(ctx, msg.ID, mentioned.ID, roomID, msgSeq); err != nil {
				slog.Warn("create mention", "error", err)
			}
			mentionedUserIDs = append(mentionedUserIDs, mentioned.ID)
		}
	}
	// Check for @RoleName mentions
	allRoles, _ := h.roles.List(ctx)
	for _, role := range allRoles {
		if !role.Mentionable {
			continue
		}
		if strings.Contains(content, "@"+role.Name) {
			roleMembers, err := h.roles.GetMembers(ctx, role.ID)
			if err != nil {
				continue
			}
			msgSeqForRole := extractMsgSeq(msg.ID)
			for _, memberID := range roleMembers {
				if memberID == user.ID {
					continue
				}
				alreadyMentioned := false
				for _, existing := range mentionedUserIDs {
					if existing == memberID {
						alreadyMentioned = true
						break
					}
				}
				if alreadyMentioned {
					continue
				}
				if err := h.mentions.Create(ctx, msg.ID, memberID, roomID, msgSeqForRole); err != nil {
					slog.Warn("create role mention", "error", err)
				}
				mentionedUserIDs = append(mentionedUserIDs, memberID)
			}
		}
	}

	truncated := content
	if strings.TrimSpace(truncated) == "" {
		truncated = attachmentPreviewText(msg.Attachments)
	}
	if len(truncated) > mentionPreviewMaxLen {
		truncated = truncated[:mentionPreviewMaxLen] + "..."
	}

	h.globalHub.Broadcast(hub.Event{Type: "new_message", Payload: map[string]interface{}{
		"roomId":   roomID,
		"msgId":    msg.ID,
		"userId":   user.ID,
		"preview":  truncated,
		"mentions": mentionedUserIDs,
	}})

	// Send push notifications.
	if h.pushSender != nil {
		if room.Type == "dm" {
			memberIDs, err := h.conversations.GetMembers(ctx, roomID)
			if err != nil {
				return
			}
			var targets []string
			for _, id := range memberIDs {
				if id != user.ID {
					targets = append(targets, id)
				}
			}
			if len(targets) > 0 {
				h.pushSender.SendToUsers(ctx, targets, push.Payload{
					Type:      "dm",
					Title:     "Message from " + user.Username,
					Body:      truncated,
					RoomID:    roomID,
					ServerURL: h.serverURL,
					Tag:       "dm-" + roomID,
					URL:       "/dm/" + roomID,
				})
			}
		} else if len(mentionedUserIDs) > 0 {
			var targets []string
			for _, id := range mentionedUserIDs {
				if id != user.ID {
					targets = append(targets, id)
				}
			}
			if len(targets) > 0 {
				h.pushSender.SendToUsers(ctx, targets, push.Payload{
					Type:      "mention",
					Title:     "Mentioned in #" + room.Name,
					Body:      truncated,
					RoomID:    roomID,
					ServerURL: h.serverURL,
					Tag:       "mention-" + roomID,
					URL:       "/channels/" + room.Name,
				})
			}
		}
	}
}

func (h *MessageHandler) ToggleReaction(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	messageID := chi.URLParam(r, "messageID")

	room, err := h.rooms.Get(r.Context(), roomID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}

	var req struct {
		Emoji string `json:"emoji"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Emoji == "" {
		writeError(w, http.StatusBadRequest, "emoji is required")
		return
	}

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	if room.Type == "dm" {
		if ok, _ := h.conversations.IsMember(r.Context(), room.ID, user.ID); !ok {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}

	added, err := h.reactions.Toggle(r.Context(), messageID, user.ID, req.Emoji)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to toggle reaction")
		return
	}

	reactionMap, err := h.reactions.ListForMessages(r.Context(), []string{messageID})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load reactions")
		return
	}
	reactions := reactionMap[messageID]

	go h.hub.BroadcastEvent(roomID, hub.RoomEvent{
		Type: "reaction_update",
		Payload: map[string]interface{}{
			"messageId": messageID,
			"reactions": reactions,
		},
	})

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"added":     added,
		"reactions": reactions,
	})
}

func (h *MessageHandler) HandleRoomWebSocket(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	room, err := h.rooms.Get(r.Context(), roomID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}
	if room.Type != "text" && room.Type != "dm" {
		writeError(w, http.StatusBadRequest, "not a text channel")
		return
	}
	if room.Type == "dm" {
		user := authmw.UserFromContext(r.Context())
		if user == nil {
			writeError(w, http.StatusUnauthorized, "not authenticated")
			return
		}
		if ok, _ := h.conversations.IsMember(r.Context(), room.ID, user.ID); !ok {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}

	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		slog.Error("room websocket upgrade", "error", err)
		return
	}

	wsSetReadDeadline(ws)

	conn := hub.WrapConn(ws)
	done := func() {}
	if h.lifecycle != nil {
		done = h.lifecycle.TrackWebSocket()
	}
	h.hub.Subscribe(roomID, conn)

	// Ping ticker: sends pings to detect dead connections.
	go func() {
		ticker := time.NewTicker(wsPingPeriod)
		defer ticker.Stop()
		for range ticker.C {
			if err := conn.WritePing(); err != nil {
				return
			}
		}
	}()

	// Read pump: blocks until client disconnects or read deadline expires.
	go func() {
		defer func() {
			done()
			h.hub.Unsubscribe(roomID, conn)
			conn.Close()
		}()
		for {
			if _, _, err := ws.ReadMessage(); err != nil {
				return
			}
		}
	}()
}

func (h *MessageHandler) DeleteMessage(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	messageID := chi.URLParam(r, "messageID")

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	msg, err := h.messages.Get(r.Context(), messageID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "message not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get message")
		return
	}

	if msg.RoomID != roomID {
		writeError(w, http.StatusNotFound, "message not found")
		return
	}

	// Own messages: always allowed. Others' messages: requires manage_messages permission.
	if msg.UserID != user.ID {
		has, err := h.roles.UserHasPermission(r.Context(), user.ID, "manage_messages")
		if err != nil {
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		}
		if !has {
			writeError(w, http.StatusForbidden, "you do not have permission to do this")
			return
		}
	}

	if err := h.messages.Delete(r.Context(), messageID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete message")
		return
	}
	for _, attachment := range msg.Attachments {
		if attachment.StorageKey == "" {
			continue
		}
		if err := h.storage.Delete(r.Context(), attachment.StorageKey); err != nil {
			slog.Warn("delete message attachment", "message_id", messageID, "attachment_id", attachment.ID, "error", err)
		}
	}

	go h.hub.BroadcastEvent(roomID, hub.RoomEvent{
		Type: "message_deleted",
		Payload: map[string]string{
			"roomId":    roomID,
			"messageId": messageID,
		},
	})
	go h.globalHub.Broadcast(hub.Event{Type: "message_deleted", Payload: map[string]string{
		"roomId":    roomID,
		"messageId": messageID,
	}})

	w.WriteHeader(http.StatusNoContent)
}
