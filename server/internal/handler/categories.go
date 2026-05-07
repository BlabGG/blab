package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/store"
)

type CategoryHandler struct {
	store     store.CategoryStore
	rooms     store.RoomStore
	roles     store.RoleStore
	globalHub hub.GlobalBroadcaster
}

func NewCategoryHandler(s store.CategoryStore, rooms store.RoomStore, roles store.RoleStore, g hub.GlobalBroadcaster) *CategoryHandler {
	return &CategoryHandler{store: s, rooms: rooms, roles: roles, globalHub: g}
}

func (h *CategoryHandler) requirePermission(ctx context.Context, w http.ResponseWriter, userID, permission string) bool {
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

func (h *CategoryHandler) List(w http.ResponseWriter, r *http.Request) {
	categories, err := h.store.List(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list categories")
		return
	}
	writeJSON(w, http.StatusOK, categories)
}

func (h *CategoryHandler) Create(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	var req struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	category, err := h.store.Create(r.Context(), req.Name)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create category")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "category_created", Payload: category})
	writeJSON(w, http.StatusCreated, category)
}

func (h *CategoryHandler) Update(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	id := chi.URLParam(r, "categoryID")
	var req struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	category, err := h.store.Update(r.Context(), id, req.Name)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "category not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update category")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "category_updated", Payload: category})
	writeJSON(w, http.StatusOK, category)
}

func (h *CategoryHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	id := chi.URLParam(r, "categoryID")
	err := h.store.Delete(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "category not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "category_deleted", Payload: map[string]string{"categoryId": id}})
	w.WriteHeader(http.StatusNoContent)
}

func (h *CategoryHandler) Reorder(w http.ResponseWriter, r *http.Request) {
	user := authmw.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if !h.requirePermission(r.Context(), w, user.ID, "manage_channels") {
		return
	}

	var req struct {
		CategoryIDs []string `json:"categoryIDs"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.CategoryIDs) == 0 {
		writeError(w, http.StatusBadRequest, "categoryIDs is required")
		return
	}
	if err := h.store.Reorder(r.Context(), req.CategoryIDs); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to reorder categories")
		return
	}
	go h.globalHub.Broadcast(hub.Event{Type: "categories_reordered", Payload: map[string]interface{}{"categoryIds": req.CategoryIDs}})
	w.WriteHeader(http.StatusNoContent)
}
