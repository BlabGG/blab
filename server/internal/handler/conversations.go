package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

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

func (h *ConversationHandler) AddMembers(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	roomID := chi.URLParam(r, "roomID")

	room, err := h.roomStore.Get(roomID)
	if err != nil {
		http.Error(w, `{"error":"room not found"}`, http.StatusNotFound)
		return
	}
	if room.Type != "dm" {
		http.Error(w, `{"error":"room is not a DM"}`, http.StatusBadRequest)
		return
	}

	isMember, err := h.convStore.IsMember(roomID, user.ID)
	if err != nil || !isMember {
		http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
		return
	}

	var req struct {
		UserIDs []string `json:"userIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid request body"}`, http.StatusBadRequest)
		return
	}
	if len(req.UserIDs) == 0 {
		http.Error(w, `{"error":"userIds required"}`, http.StatusBadRequest)
		return
	}

	// Validate all user IDs exist
	for _, id := range req.UserIDs {
		if _, err := h.userStore.GetByID(id); err != nil {
			http.Error(w, `{"error":"user not found: `+id+`"}`, http.StatusBadRequest)
			return
		}
	}

	// Filter out users already in the conversation
	existingMembers, err := h.convStore.GetMembers(roomID)
	if err != nil {
		http.Error(w, `{"error":"failed to get members"}`, http.StatusInternalServerError)
		return
	}
	existingSet := make(map[string]bool, len(existingMembers))
	for _, id := range existingMembers {
		existingSet[id] = true
	}
	var newIDs []string
	for _, id := range req.UserIDs {
		if !existingSet[id] {
			newIDs = append(newIDs, id)
		}
	}

	if len(newIDs) > 0 {
		if err := h.convStore.AddMembers(roomID, newIDs); err != nil {
			http.Error(w, `{"error":"failed to add members"}`, http.StatusInternalServerError)
			return
		}
	}

	// Fetch full updated member list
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
	}

	go h.globalHub.Broadcast(hub.Event{Type: "conversation_members_added", Payload: resp})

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

	if len(rooms) == 0 {
		writeJSON(w, http.StatusOK, []struct{}{})
		return
	}

	roomIDs := make([]string, len(rooms))
	for i, room := range rooms {
		roomIDs[i] = room.ID
	}

	membersMap, err := h.convStore.GetMembersForRooms(roomIDs)
	if err != nil {
		http.Error(w, `{"error":"failed to get members"}`, http.StatusInternalServerError)
		return
	}

	// Collect unique user IDs
	uniqueIDs := make(map[string]struct{})
	for _, ids := range membersMap {
		for _, id := range ids {
			uniqueIDs[id] = struct{}{}
		}
	}
	allUserIDs := make([]string, 0, len(uniqueIDs))
	for id := range uniqueIDs {
		allUserIDs = append(allUserIDs, id)
	}

	users, err := h.userStore.GetByIDs(allUserIDs)
	if err != nil {
		http.Error(w, `{"error":"failed to get users"}`, http.StatusInternalServerError)
		return
	}
	userMap := make(map[string]*model.User, len(users))
	for _, u := range users {
		userMap[u.ID] = u
	}

	type conversationJSON struct {
		Room    *model.Room   `json:"room"`
		Members []*model.User `json:"members"`
	}

	out := make([]conversationJSON, 0, len(rooms))
	for _, room := range rooms {
		memberIDs := membersMap[room.ID]
		members := make([]*model.User, 0, len(memberIDs))
		for _, id := range memberIDs {
			if u, ok := userMap[id]; ok {
				members = append(members, u)
			}
		}
		out = append(out, conversationJSON{Room: room, Members: members})
	}

	writeJSON(w, http.StatusOK, out)
}
