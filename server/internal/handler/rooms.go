package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"

	"github.com/go-chi/chi/v5"
	"github.com/gorilla/websocket"

	"banter/server/internal/hub"
	authmw "banter/server/internal/middleware"
	"banter/server/internal/push"
	"banter/server/internal/store"
	"banter/server/pkg/lkservice"

	"github.com/livekit/protocol/livekit"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		return origin == "https://chat.dlett.io" ||
			origin == "http://localhost:5173"
	},
}

var mentionRegex = regexp.MustCompile(`@(\w+)`)

type RoomHandler struct {
	store         store.RoomStore
	messages      store.MessageStore
	users         store.UserStore
	mentions      store.MentionStore
	reactions     store.ReactionStore
	conversations store.ConversationStore
	lk            *lkservice.Service
	hub           *hub.Hub
	globalHub     *hub.GlobalHub
	pushSender    *push.Sender
}

func NewRoomHandler(s store.RoomStore, m store.MessageStore, us store.UserStore, ms store.MentionStore, rs store.ReactionStore, cs store.ConversationStore, lk *lkservice.Service, h *hub.Hub, g *hub.GlobalHub, ps *push.Sender) *RoomHandler {
	return &RoomHandler{store: s, messages: m, users: us, mentions: ms, reactions: rs, conversations: cs, lk: lk, hub: h, globalHub: g, pushSender: ps}
}

func (h *RoomHandler) List(w http.ResponseWriter, r *http.Request) {
	rooms, err := h.store.List()
	if err != nil {
		http.Error(w, `{"error":"failed to list rooms"}`, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, rooms)
}

func (h *RoomHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
		Type string `json:"type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		http.Error(w, `{"error":"name is required"}`, http.StatusBadRequest)
		return
	}

	if req.Type == "" {
		req.Type = "voice"
	}
	if req.Type != "voice" && req.Type != "text" {
		http.Error(w, `{"error":"type must be voice or text"}`, http.StatusBadRequest)
		return
	}

	if req.Type == "voice" {
		if _, err := h.lk.CreateRoom(r.Context(), req.Name); err != nil {
			http.Error(w, `{"error":"failed to create livekit room"}`, http.StatusInternalServerError)
			return
		}
	}

	room, err := h.store.Create(req.Name, req.Type)
	if err != nil {
		http.Error(w, `{"error":"failed to create room"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_created", Payload: room})
	writeJSON(w, http.StatusCreated, room)
}

func (h *RoomHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Update(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	var req struct {
		Name         string `json:"name"`
		AudioQuality string `json:"audioQuality"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		http.Error(w, `{"error":"name is required"}`, http.StatusBadRequest)
		return
	}
	room, err := h.store.Update(id, req.Name, req.AudioQuality)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to update room"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_updated", Payload: room})
	writeJSON(w, http.StatusOK, room)
}

func (h *RoomHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}

	if room.Type == "voice" {
		_ = h.lk.DeleteRoom(r.Context(), room.Name)
	}

	if err := h.store.Delete(id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"failed to delete room"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "room_deleted", Payload: map[string]string{"roomId": id}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) Reorder(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RoomIDs []string `json:"roomIDs"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.RoomIDs) == 0 {
		http.Error(w, `{"error":"roomIDs is required"}`, http.StatusBadRequest)
		return
	}
	if err := h.store.Reorder(req.RoomIDs); err != nil {
		http.Error(w, `{"error":"failed to reorder rooms"}`, http.StatusInternalServerError)
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "rooms_reordered", Payload: map[string]interface{}{"roomIds": req.RoomIDs}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoomHandler) ListParticipants(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roomID")
	room, err := h.store.Get(id)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}

	participants, err := h.lk.ListParticipants(r.Context(), room.Name)
	if err != nil {
		http.Error(w, `{"error":"failed to list participants"}`, http.StatusInternalServerError)
		return
	}

	type participantInfo struct {
		Identity       string `json:"identity"`
		SID            string `json:"sid"`
		IsMuted        bool   `json:"isMuted"`
		IsCameraOn     bool   `json:"isCameraOn"`
		IsScreenSharing bool  `json:"isScreenSharing"`
	}
	out := make([]participantInfo, len(participants))
	for i, p := range participants {
		isMuted, isCameraOn, isScreenSharing := extractTrackStatus(p.Tracks)
		out[i] = participantInfo{
			Identity:        p.Identity,
			SID:             p.Sid,
			IsMuted:         isMuted,
			IsCameraOn:      isCameraOn,
			IsScreenSharing: isScreenSharing,
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func extractTrackStatus(tracks []*livekit.TrackInfo) (isMuted, isCameraOn, isScreenSharing bool) {
	isMuted = true // muted by default (no mic track = muted)
	for _, t := range tracks {
		switch t.Source {
		case livekit.TrackSource_MICROPHONE:
			isMuted = t.Muted
		case livekit.TrackSource_CAMERA:
			isCameraOn = !t.Muted
		case livekit.TrackSource_SCREEN_SHARE:
			isScreenSharing = !t.Muted
		}
	}
	return
}

func (h *RoomHandler) ListMessages(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	room, err := h.store.Get(roomID)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}
	if room.Type != "text" && room.Type != "dm" {
		http.Error(w, `{"error":"not a text channel"}`, http.StatusBadRequest)
		return
	}
	if room.Type == "dm" {
		user := authmw.UserFromContext(r.Context())
		if user == nil {
			http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
			return
		}
		if ok, _ := h.conversations.IsMember(room.ID, user.ID); !ok {
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
	}

	before := r.URL.Query().Get("before")
	messages, err := h.messages.List(roomID, before, 50)
	if err != nil {
		http.Error(w, `{"error":"failed to list messages"}`, http.StatusInternalServerError)
		return
	}

	if len(messages) > 0 {
		msgIDs := make([]string, len(messages))
		for i, m := range messages {
			msgIDs[i] = m.ID
		}
		reactionMap, err := h.reactions.ListForMessages(msgIDs)
		if err != nil {
			log.Printf("list reactions: %v", err)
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

func (h *RoomHandler) SendMessage(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	room, err := h.store.Get(roomID)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}
	if room.Type != "text" && room.Type != "dm" {
		http.Error(w, `{"error":"not a text channel"}`, http.StatusBadRequest)
		return
	}
	if room.Type == "dm" {
		user := authmw.UserFromContext(r.Context())
		if user == nil {
			http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
			return
		}
		if ok, _ := h.conversations.IsMember(room.ID, user.ID); !ok {
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
	}

	var req struct {
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid request body"}`, http.StatusBadRequest)
		return
	}
	if len(req.Content) == 0 || len(req.Content) > 2000 {
		http.Error(w, `{"error":"content must be 1-2000 characters"}`, http.StatusBadRequest)
		return
	}

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	msg, err := h.messages.Create(roomID, user.ID, req.Content)
	if err != nil {
		http.Error(w, `{"error":"failed to send message"}`, http.StatusInternalServerError)
		return
	}

	// Parse @mentions from content
	var mentionedUserIDs []string
	matches := mentionRegex.FindAllStringSubmatch(req.Content, -1)
	if len(matches) > 0 {
		seen := make(map[string]bool)
		for _, m := range matches {
			username := m[1]
			if seen[username] {
				continue
			}
			seen[username] = true
			mentioned, _, err := h.users.GetByUsername(username)
			if err != nil {
				continue
			}
			if err := h.mentions.Create(msg.ID, mentioned.ID, roomID); err != nil {
				log.Printf("create mention: %v", err)
			}
			mentionedUserIDs = append(mentionedUserIDs, mentioned.ID)
		}
	}
	msg.Mentions = mentionedUserIDs

	go h.hub.Broadcast(roomID, msg)

	truncated := req.Content
	if len(truncated) > 100 {
		truncated = truncated[:100] + "..."
	}

	go h.globalHub.Broadcast(hub.Event{Type: "new_message", Payload: map[string]interface{}{
		"roomId":   roomID,
		"msgId":    msg.ID,
		"userId":   user.ID,
		"preview":  truncated,
		"mentions": mentionedUserIDs,
	}})

	// Send push notifications
	if h.pushSender != nil {
		go func() {
			truncated := req.Content
			if len(truncated) > 100 {
				truncated = truncated[:100] + "..."
			}

			if room.Type == "dm" {
				memberIDs, err := h.conversations.GetMembers(roomID)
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
					h.pushSender.SendToUsers(targets, push.Payload{
						Type:   "dm",
						Title:  "Message from " + user.Username,
						Body:   truncated,
						RoomID: roomID,
						Tag:    "dm-" + roomID,
						URL:    "/dm/" + roomID,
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
					h.pushSender.SendToUsers(targets, push.Payload{
						Type:   "mention",
						Title:  "Mentioned in #" + room.Name,
						Body:   truncated,
						RoomID: roomID,
						Tag:    "mention-" + roomID,
						URL:    "/channels/" + room.Name,
					})
				}
			}
		}()
	}

	writeJSON(w, http.StatusCreated, msg)
}

func (h *RoomHandler) ToggleReaction(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	messageID := chi.URLParam(r, "messageID")

	room, err := h.store.Get(roomID)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}

	var req struct {
		Emoji string `json:"emoji"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Emoji == "" {
		http.Error(w, `{"error":"emoji is required"}`, http.StatusBadRequest)
		return
	}

	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	if room.Type == "dm" {
		if ok, _ := h.conversations.IsMember(room.ID, user.ID); !ok {
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
	}

	added, err := h.reactions.Toggle(messageID, user.ID, req.Emoji)
	if err != nil {
		http.Error(w, `{"error":"failed to toggle reaction"}`, http.StatusInternalServerError)
		return
	}

	reactionMap, err := h.reactions.ListForMessages([]string{messageID})
	if err != nil {
		http.Error(w, `{"error":"failed to load reactions"}`, http.StatusInternalServerError)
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

func (h *RoomHandler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	roomID := chi.URLParam(r, "roomID")
	room, err := h.store.Get(roomID)
	if errors.Is(err, store.ErrNotFound) {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}
	if room.Type != "text" && room.Type != "dm" {
		http.Error(w, `{"error":"not a text channel"}`, http.StatusBadRequest)
		return
	}
	if room.Type == "dm" {
		user := authmw.UserFromContext(r.Context())
		if user == nil {
			http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
			return
		}
		if ok, _ := h.conversations.IsMember(room.ID, user.ID); !ok {
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
	}

	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("websocket upgrade: %v", err)
		return
	}

	conn := hub.WrapConn(ws)
	h.hub.Subscribe(roomID, conn)

	// Read pump: blocks until client disconnects or error.
	go func() {
		defer func() {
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

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
