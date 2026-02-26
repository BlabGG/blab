package handler

import (
	"bytes"
	"fmt"
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"log/slog"
	"net/http"
	"os"

	"golang.org/x/image/draw"
	"golang.org/x/image/webp"

	"github.com/dlett/blab/server/internal/hub"
	"github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/storage"
	"github.com/dlett/blab/server/internal/store"
)

type AvatarHandler struct {
	users     store.UserStore
	storage   storage.Storage
	globalHub hub.GlobalBroadcaster
}

func NewAvatarHandler(users store.UserStore, storage storage.Storage, globalHub hub.GlobalBroadcaster) *AvatarHandler {
	return &AvatarHandler{users: users, storage: storage, globalHub: globalHub}
}

var allowedTypes = map[string]bool{
	"image/jpeg": true,
	"image/png":  true,
	"image/gif":  true,
	"image/webp": true,
}

func (h *AvatarHandler) Upload(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	if err := r.ParseMultipartForm(5 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "file too large (max 5MB)")
		return
	}

	file, header, err := r.FormFile("avatar")
	if err != nil {
		writeError(w, http.StatusBadRequest, "missing avatar file")
		return
	}
	defer file.Close()

	ct := header.Header.Get("Content-Type")
	if !allowedTypes[ct] {
		writeError(w, http.StatusBadRequest, "unsupported image type")
		return
	}

	var src image.Image
	if ct == "image/webp" {
		src, err = webp.Decode(file)
	} else {
		switch ct {
		case "image/jpeg":
			src, err = jpeg.Decode(file)
		case "image/png":
			src, err = png.Decode(file)
		case "image/gif":
			src, err = gif.Decode(file)
		}
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "failed to decode image")
		return
	}

	bounds := src.Bounds()
	if bounds.Dx() > 4096 || bounds.Dy() > 4096 {
		writeError(w, http.StatusBadRequest, "image too large (max 4096x4096)")
		return
	}

	dst := image.NewRGBA(image.Rect(0, 0, 256, 256))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, bounds, draw.Over, nil)

	var buf bytes.Buffer
	if err := png.Encode(&buf, dst); err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	key := "avatars/" + user.ID + ".png"
	if err := h.storage.Save(r.Context(), key, buf.Bytes(), "image/png"); err != nil {
		slog.Error("avatar upload: storage save", "error", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	if err := h.users.SetAvatarPath(user.ID, key); err != nil {
		slog.Error("avatar upload: set path", "error", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	updated, err := h.users.GetByID(user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	writeJSON(w, http.StatusOK, updated)
	h.globalHub.Broadcast(hub.Event{
		Type:    "user_updated",
		Payload: updated,
	})
}

func (h *AvatarHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	key := "avatars/" + user.ID + ".png"
	_ = h.storage.Delete(r.Context(), key)

	if err := h.users.SetAvatarPath(user.ID, ""); err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	updated, err := h.users.GetByID(user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	writeJSON(w, http.StatusOK, updated)
	h.globalHub.Broadcast(hub.Event{
		Type:    "user_updated",
		Payload: updated,
	})
}

// ServeFiles returns a handler that serves locally-stored files under the
// given URL prefix from baseDir. Only used in local storage mode.
func ServeFiles(urlPrefix, baseDir string) http.HandlerFunc {
	fs := http.StripPrefix(urlPrefix, http.FileServer(http.Dir(baseDir)))
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=3600")
		fs.ServeHTTP(w, r)
	}
}

// EnsureDir creates the upload directory if it doesn't exist.
func EnsureDir(path string) error {
	if err := os.MkdirAll(path, 0755); err != nil {
		return fmt.Errorf("create upload dir: %w", err)
	}
	return nil
}
