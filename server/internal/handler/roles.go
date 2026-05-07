package handler

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
	"github.com/dlett/blab/server/internal/store"
)

type RoleHandler struct {
	roles     store.RoleStore
	globalHub hub.GlobalBroadcaster
}

func NewRoleHandler(roles store.RoleStore, globalHub hub.GlobalBroadcaster) *RoleHandler {
	return &RoleHandler{roles: roles, globalHub: globalHub}
}

func (h *RoleHandler) requirePermission(ctx context.Context, w http.ResponseWriter, userID, permission string) bool {
	has, err := h.roles.UserHasPermission(ctx, userID, permission)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return false
	}
	if !has {
		writeError(w, http.StatusForbidden, "you do not have permission to do this")
		return false
	}
	return true
}

func (h *RoleHandler) List(w http.ResponseWriter, r *http.Request) {
	roles, err := h.roles.List(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list roles")
		return
	}
	writeJSON(w, http.StatusOK, roles)
}

func (h *RoleHandler) Create(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_roles") {
		return
	}

	var req struct {
		Name              string                `json:"name"`
		Color             string                `json:"color"`
		Icon              string                `json:"icon"`
		Position          int                   `json:"position"`
		DisplaySeparately bool                  `json:"displaySeparately"`
		Mentionable       bool                  `json:"mentionable"`
		Permissions       model.RolePermissions `json:"permissions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	role, err := h.roles.Create(r.Context(), req.Name, req.Color, req.Icon, req.Position, req.DisplaySeparately, req.Mentionable, req.Permissions)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create role")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "role_created", Payload: role})
	writeJSON(w, http.StatusCreated, role)
}

func (h *RoleHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "roleID")
	role, err := h.roles.Get(r.Context(), id)
	if err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "role not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to get role")
		return
	}
	writeJSON(w, http.StatusOK, role)
}

func (h *RoleHandler) Update(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_roles") {
		return
	}

	id := chi.URLParam(r, "roleID")
	existing, err := h.roles.Get(r.Context(), id)
	if err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "role not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to get role")
		return
	}

	var req struct {
		Name              *string                `json:"name"`
		Color             *string                `json:"color"`
		Icon              *string                `json:"icon"`
		Position          *int                   `json:"position"`
		DisplaySeparately *bool                  `json:"displaySeparately"`
		Mentionable       *bool                  `json:"mentionable"`
		Permissions       *model.RolePermissions `json:"permissions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if req.Name != nil {
		existing.Name = *req.Name
	}
	if req.Color != nil {
		existing.Color = *req.Color
	}
	if req.Icon != nil {
		existing.Icon = *req.Icon
	}
	if req.Position != nil {
		existing.Position = *req.Position
	}
	if req.DisplaySeparately != nil {
		existing.DisplaySeparately = *req.DisplaySeparately
	}
	if req.Mentionable != nil {
		existing.Mentionable = *req.Mentionable
	}
	if req.Permissions != nil {
		existing.Permissions = *req.Permissions
	}

	if err := h.roles.Update(r.Context(), existing); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update role")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "role_updated", Payload: existing})
	writeJSON(w, http.StatusOK, existing)
}

func (h *RoleHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_roles") {
		return
	}

	id := chi.URLParam(r, "roleID")
	if err := h.roles.Delete(r.Context(), id); err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "role not found")
			return
		}
		if err.Error() == "cannot delete system role" {
			writeError(w, http.StatusForbidden, "cannot delete system role")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to delete role")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "role_deleted", Payload: map[string]string{"roleId": id}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoleHandler) Reorder(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_roles") {
		return
	}

	var req struct {
		RoleIDs []string `json:"roleIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.RoleIDs) == 0 {
		writeError(w, http.StatusBadRequest, "roleIds is required")
		return
	}

	if err := h.roles.Reorder(r.Context(), req.RoleIDs); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to reorder roles")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "roles_reordered", Payload: map[string]interface{}{"roleIds": req.RoleIDs}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoleHandler) ListMembers(w http.ResponseWriter, r *http.Request) {
	roleID := chi.URLParam(r, "roleID")
	members, err := h.roles.GetMembers(r.Context(), roleID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list members")
		return
	}
	writeJSON(w, http.StatusOK, members)
}

func (h *RoleHandler) AddMember(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_roles") {
		return
	}

	roleID := chi.URLParam(r, "roleID")
	var req struct {
		UserID string `json:"userId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.UserID == "" {
		writeError(w, http.StatusBadRequest, "userId is required")
		return
	}

	if err := h.roles.AddMember(r.Context(), roleID, req.UserID); err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "role not found")
			return
		}
		if err.Error() == "cannot add members to everyone role" {
			writeError(w, http.StatusBadRequest, "cannot add members to everyone role")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to add member")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "role_member_added", Payload: map[string]string{
		"roleId": roleID,
		"userId": req.UserID,
	}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *RoleHandler) RemoveMember(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_roles") {
		return
	}

	roleID := chi.URLParam(r, "roleID")
	targetUserID := chi.URLParam(r, "userID")

	// Ensure at least one Super Admin remains
	role, err := h.roles.Get(r.Context(), roleID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get role")
		return
	}
	if role.IsEveryone {
		writeError(w, http.StatusBadRequest, "cannot remove members from everyone role")
		return
	}
	if role.IsSystem {
		count, err := h.roles.MemberCount(r.Context(), roleID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to count members")
			return
		}
		if count <= 1 {
			writeError(w, http.StatusForbidden, "cannot remove the last member of a system role")
			return
		}
	}

	if err := h.roles.RemoveMember(r.Context(), roleID, targetUserID); err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "member not found")
			return
		}
		if err.Error() == "cannot remove members from everyone role" {
			writeError(w, http.StatusBadRequest, "cannot remove members from everyone role")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to remove member")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "role_member_removed", Payload: map[string]string{
		"roleId": roleID,
		"userId": targetUserID,
	}})
	w.WriteHeader(http.StatusNoContent)
}
