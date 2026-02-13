package handler

import (
	"encoding/json"
	"net/http"

	"banter/server/internal/hub"
	authmw "banter/server/internal/middleware"
	"banter/server/internal/model"
	"banter/server/internal/store"
)

type ConversationHandler struct {
	convStore store.ConversationStore
	roomStore store.RoomStore
	userStore store.UserStore
	globalHub *hub.GlobalHub
}

func NewConversationHandler(cs store.ConversationStore, rs store.RoomStore, us store.UserStore, g *hub.GlobalHub) *ConversationHandler {
	return &ConversationHandler{convStore: cs, roomStore: rs, userStore: us, globalHub: g}
}

func (h *ConversationHandler) FindOrCreate(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	var req struct {
		MemberIDs []string `json:"memberIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid request body"}`, http.StatusBadRequest)
		return
	}

	if len(req.MemberIDs) < 2 {
		http.Error(w, `{"error":"at least 2 members required"}`, http.StatusBadRequest)
		return
	}

	// Validate caller is in the member list
	callerIncluded := false
	for _, id := range req.MemberIDs {
		if id == user.ID {
			callerIncluded = true
			break
		}
	}
	if !callerIncluded {
		http.Error(w, `{"error":"caller must be a member"}`, http.StatusBadRequest)
		return
	}

	// Validate all user IDs exist
	for _, id := range req.MemberIDs {
		if _, err := h.userStore.GetByID(id); err != nil {
			http.Error(w, `{"error":"user not found: `+id+`"}`, http.StatusBadRequest)
			return
		}
	}

	roomID, created, err := h.convStore.FindOrCreate(req.MemberIDs)
	if err != nil {
		http.Error(w, `{"error":"failed to create conversation"}`, http.StatusInternalServerError)
		return
	}

	room, err := h.roomStore.Get(roomID)
	if err != nil {
		http.Error(w, `{"error":"failed to get room"}`, http.StatusInternalServerError)
		return
	}

	memberIDs, err := h.convStore.GetMembers(roomID)
	if err != nil {
		http.Error(w, `{"error":"failed to get members"}`, http.StatusInternalServerError)
		return
	}

	members := make([]*model.User, 0, len(memberIDs))
	for _, id := range memberIDs {
		u, err := h.userStore.GetByID(id)
		if err != nil {
			continue
		}
		members = append(members, u)
	}

	resp := map[string]interface{}{
		"room":    room,
		"members": members,
		"created": created,
	}

	if created {
		go h.globalHub.Broadcast(hub.Event{Type: "conversation_created", Payload: resp})
	}

	writeJSON(w, http.StatusOK, resp)
}

func (h *ConversationHandler) List(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	rooms, err := h.convStore.ListForUser(user.ID)
	if err != nil {
		http.Error(w, `{"error":"failed to list conversations"}`, http.StatusInternalServerError)
		return
	}

	type conversationJSON struct {
		Room    *model.Room   `json:"room"`
		Members []*model.User `json:"members"`
	}

	out := make([]conversationJSON, 0, len(rooms))
	for _, room := range rooms {
		memberIDs, err := h.convStore.GetMembers(room.ID)
		if err != nil {
			continue
		}
		members := make([]*model.User, 0, len(memberIDs))
		for _, id := range memberIDs {
			u, err := h.userStore.GetByID(id)
			if err != nil {
				continue
			}
			members = append(members, u)
		}
		out = append(out, conversationJSON{Room: room, Members: members})
	}

	writeJSON(w, http.StatusOK, out)
}
