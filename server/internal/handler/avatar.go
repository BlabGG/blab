package handler

import (
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path"
	"strings"
	"time"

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

	data, err := io.ReadAll(file)
	if err != nil {
		writeError(w, http.StatusBadRequest, "failed to read image")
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

	src, _, err := decodeUploadedRasterImage(data, header.Header.Get("Content-Type"), maxUploadedRasterDimension)
	if err != nil {
		if errors.Is(err, errUploadedImageTooLarge) {
			writeError(w, http.StatusBadRequest, "image too large (max 4096x4096)")
			return
		}
		writeError(w, http.StatusBadRequest, "failed to decode image")
		return
	}

	baseKey := path.Join("avatars", user.ID, fmt.Sprintf("%d", time.Now().UnixNano()))
	variantSet, err := buildOptimizedImageVariants(baseKey, src, avatarVariantSpecs, "128")
	if err != nil {
		slog.Error("avatar upload: encode variants", "error", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if err := saveImageVariants(r.Context(), h.storage, variantSet.Variants); err != nil {
		slog.Error("avatar upload: storage save", "error", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	key := variantSet.DefaultKey
	previousAvatarPath, err := h.users.SetAvatarPath(r.Context(), user.ID, key)
	if err != nil {
		deleteImageFamily(r.Context(), h.storage, key)
		slog.Error("avatar upload: set path", "error", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	deleteImageFamily(r.Context(), h.storage, previousAvatarPath)

	updated, err := h.users.GetByID(r.Context(), user.ID)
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

	previousAvatarPath, err := h.users.SetAvatarPath(r.Context(), user.ID, "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	deleteImageFamily(r.Context(), h.storage, previousAvatarPath)
	_ = h.storage.Delete(r.Context(), "avatars/"+user.ID+".png")

	updated, err := h.users.GetByID(r.Context(), user.ID)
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
	dir := http.Dir(baseDir)
	prefix := "/" + strings.Trim(urlPrefix, "/") + "/"
	return func(w http.ResponseWriter, r *http.Request) {
		rawKey := strings.TrimPrefix(r.URL.Path, prefix)
		if rawKey == r.URL.Path {
			http.NotFound(w, r)
			return
		}
		key, ok := cleanServedFileKey(rawKey)
		if !ok {
			http.NotFound(w, r)
			return
		}

		file, err := dir.Open(key)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer file.Close()

		info, err := file.Stat()
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}

		w.Header().Set("Cache-Control", storage.CacheControlForKey(key))
		w.Header().Set("ETag", localFileETag(info))
		if shouldServeAsDownload(key) {
			w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": path.Base(key)}))
		}
		http.ServeContent(w, r, info.Name(), info.ModTime(), file)
	}
}

func cleanServedFileKey(raw string) (string, bool) {
	raw = strings.TrimSpace(strings.TrimLeft(raw, "/"))
	if raw == "" || strings.Contains(raw, "\x00") {
		return "", false
	}
	for _, segment := range strings.Split(raw, "/") {
		if segment == ".." {
			return "", false
		}
	}
	cleaned := strings.TrimLeft(path.Clean("/"+raw), "/")
	return cleaned, cleaned != "." && cleaned != ""
}

func localFileETag(info os.FileInfo) string {
	return fmt.Sprintf(`W/"%x-%x"`, info.Size(), info.ModTime().UnixNano())
}

func shouldServeAsDownload(key string) bool {
	if !strings.HasPrefix(key, "message-attachments/") {
		return false
	}
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(mime.TypeByExtension(path.Ext(key)), ";")[0]))
	return !strings.HasPrefix(contentType, "image/") && !strings.HasPrefix(contentType, "video/")
}

// EnsureDir creates the upload directory if it doesn't exist.
func EnsureDir(path string) error {
	if err := os.MkdirAll(path, 0755); err != nil {
		return fmt.Errorf("create upload dir: %w", err)
	}
	return nil
}
