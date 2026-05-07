package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
	"github.com/dlett/blab/server/internal/store"
)

type ConversationHandler struct {
	convStore store.ConversationStore
	roomStore store.RoomStore
	userStore store.UserStore
	globalHub hub.GlobalBroadcaster
}

func NewConversationHandler(cs store.ConversationStore, rs store.RoomStore, us store.UserStore, g hub.GlobalBroadcaster) *ConversationHandler {
	return &ConversationHandler{convStore: cs, roomStore: rs, userStore: us, globalHub: g}
}

func (h *ConversationHandler) FindOrCreate(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		MemberIDs []string `json:"memberIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if len(req.MemberIDs) < 2 {
		writeError(w, http.StatusBadRequest, "at least 2 members required")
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
		writeError(w, http.StatusBadRequest, "caller must be a member")
		return
	}

	// Validate all user IDs exist
	for _, id := range req.MemberIDs {
		if _, err := h.userStore.GetByID(r.Context(), id); err != nil {
			writeError(w, http.StatusBadRequest, "user not found: "+id)
			return
		}
	}

	roomID, created, err := h.convStore.FindOrCreate(r.Context(), req.MemberIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create conversation")
		return
	}

	room, err := h.roomStore.Get(r.Context(), roomID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get room")
		return
	}

	memberIDs, err := h.convStore.GetMembers(r.Context(), roomID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get members")
		return
	}

	members := make([]*model.User, 0, len(memberIDs))
	for _, id := range memberIDs {
		u, err := h.userStore.GetByID(r.Context(), id)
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	roomID := chi.URLParam(r, "roomID")

	room, err := h.roomStore.Get(r.Context(), roomID)
	if err != nil {
		writeError(w, http.StatusNotFound, "room not found")
		return
	}
	if room.Type != "dm" {
		writeError(w, http.StatusBadRequest, "room is not a DM")
		return
	}

	isMember, err := h.convStore.IsMember(r.Context(), roomID, user.ID)
	if err != nil || !isMember {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	var req struct {
		UserIDs []string `json:"userIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if len(req.UserIDs) == 0 {
		writeError(w, http.StatusBadRequest, "userIds required")
		return
	}

	// Validate all user IDs exist
	for _, id := range req.UserIDs {
		if _, err := h.userStore.GetByID(r.Context(), id); err != nil {
			writeError(w, http.StatusBadRequest, "user not found: "+id)
			return
		}
	}

	// Filter out users already in the conversation
	existingMembers, err := h.convStore.GetMembers(r.Context(), roomID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get members")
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
		if err := h.convStore.AddMembers(r.Context(), roomID, newIDs); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to add members")
			return
		}
	}

	// Fetch full updated member list
	memberIDs, err := h.convStore.GetMembers(r.Context(), roomID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get members")
		return
	}
	members := make([]*model.User, 0, len(memberIDs))
	for _, id := range memberIDs {
		u, err := h.userStore.GetByID(r.Context(), id)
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
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	rooms, err := h.convStore.ListForUser(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list conversations")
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

	membersMap, err := h.convStore.GetMembersForRooms(r.Context(), roomIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get members")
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

	users, err := h.userStore.GetByIDs(r.Context(), allUserIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get users")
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
