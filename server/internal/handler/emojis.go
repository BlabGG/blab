package handler

import (
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	"github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/storage"
	"github.com/dlett/blab/server/internal/store"
)

var emojiNameRegex = regexp.MustCompile(`^[a-z0-9_]{2,32}$`)

var emojiExtByContentType = map[string]string{
	"image/png":  ".png",
	"image/jpeg": ".jpg",
	"image/gif":  ".gif",
	"image/webp": ".webp",
}

type EmojiHandler struct {
	emojis    store.EmojiStore
	roles     store.RoleStore
	storage   storage.Storage
	globalHub hub.GlobalBroadcaster
}

func NewEmojiHandler(emojis store.EmojiStore, roles store.RoleStore, storage storage.Storage, globalHub hub.GlobalBroadcaster) *EmojiHandler {
	return &EmojiHandler{emojis: emojis, roles: roles, storage: storage, globalHub: globalHub}
}

func (h *EmojiHandler) List(w http.ResponseWriter, r *http.Request) {
	emojis, err := h.emojis.List(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list emojis")
		return
	}
	writeJSON(w, http.StatusOK, emojis)
}

func (h *EmojiHandler) Upload(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	has, err := h.roles.UserHasPermission(r.Context(), user.ID, "manage_emojis")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if !has {
		writeError(w, http.StatusForbidden, "you do not have permission to do this")
		return
	}

	if err := r.ParseMultipartForm(5 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "file too large (max 5MB)")
		return
	}

	name := strings.ToLower(strings.TrimSpace(r.FormValue("name")))
	if !emojiNameRegex.MatchString(name) {
		writeError(w, http.StatusBadRequest, "name must be 2-32 chars of lowercase letters, numbers, or underscores")
		return
	}

	file, _, err := r.FormFile("emoji")
	if err != nil {
		writeError(w, http.StatusBadRequest, "missing emoji file")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(file)
	if err != nil {
		writeError(w, http.StatusBadRequest, "failed to read emoji file")
		return
	}
	if len(data) == 0 {
		writeError(w, http.StatusBadRequest, "empty file")
		return
	}
	if len(data) > 5<<20 {
		writeError(w, http.StatusBadRequest, "file too large (max 5MB)")
		return
	}

	detected := http.DetectContentType(data)
	ext, ok := emojiExtByContentType[detected]
	if !ok {
		writeError(w, http.StatusBadRequest, "unsupported image type")
		return
	}

	baseKey := path.Join("emojis", fmt.Sprintf("%s_%d", name, time.Now().UnixNano()))
	key := ""
	if shouldStoreOriginalUpload(detected, data) {
		if err := validateUploadedRasterDimensions(data, detected, 1024); err != nil {
			if errors.Is(err, errUploadedImageTooLarge) {
				writeError(w, http.StatusBadRequest, "emoji image too large (max 1024x1024)")
				return
			}
			writeError(w, http.StatusBadRequest, "failed to decode emoji file")
			return
		}
		key = path.Join(baseKey, "original"+ext)
		if err := h.storage.Save(r.Context(), key, data, detected); err != nil {
			slog.Error("emoji upload: storage save", "error", err)
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		}
	} else {
		src, _, err := decodeUploadedRasterImage(data, detected, 1024)
		if err != nil {
			if errors.Is(err, errUploadedImageTooLarge) {
				writeError(w, http.StatusBadRequest, "emoji image too large (max 1024x1024)")
				return
			}
			writeError(w, http.StatusBadRequest, "failed to decode emoji file")
			return
		}
		variantSet, err := buildOptimizedImageVariants(baseKey, src, emojiVariantSpecs, "64")
		if err != nil {
			slog.Error("emoji upload: encode variants", "error", err)
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		}
		if err := saveImageVariants(r.Context(), h.storage, variantSet.Variants); err != nil {
			slog.Error("emoji upload: storage save", "error", err)
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		}
		key = variantSet.DefaultKey
	}

	emoji, err := h.emojis.Create(r.Context(), name, key)
	if err != nil {
		deleteImageFamily(r.Context(), h.storage, key)
		if err == store.ErrConflict {
			writeError(w, http.StatusConflict, "emoji name already exists")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to save emoji")
		return
	}

	go h.globalHub.Broadcast(hub.Event{Type: "emoji_created", Payload: emoji})
	writeJSON(w, http.StatusCreated, emoji)
}

func (h *EmojiHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	has, err := h.roles.UserHasPermission(r.Context(), user.ID, "manage_emojis")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if !has {
		writeError(w, http.StatusForbidden, "you do not have permission to do this")
		return
	}

	id := chi.URLParam(r, "emojiID")
	existing, err := h.emojis.Get(r.Context(), id)
	if err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "emoji not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to get emoji")
		return
	}

	if err := h.emojis.Delete(r.Context(), id); err != nil {
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "emoji not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to delete emoji")
		return
	}

	deleteImageFamily(r.Context(), h.storage, existing.ImagePath)
	go h.globalHub.Broadcast(hub.Event{Type: "emoji_deleted", Payload: map[string]string{"emojiId": id}})
	w.WriteHeader(http.StatusNoContent)
}
