package handler

import (
	"fmt"
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"net/http"
	"os"
	"path/filepath"

	"golang.org/x/image/draw"
	"golang.org/x/image/webp"

	"banter/server/internal/middleware"
	"banter/server/internal/store"
)

type AvatarHandler struct {
	users     store.UserStore
	uploadDir string
}

func NewAvatarHandler(users store.UserStore, uploadDir string) *AvatarHandler {
	return &AvatarHandler{users: users, uploadDir: uploadDir}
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
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	if err := r.ParseMultipartForm(5 << 20); err != nil {
		http.Error(w, `{"error":"file too large (max 5MB)"}`, http.StatusBadRequest)
		return
	}

	file, header, err := r.FormFile("avatar")
	if err != nil {
		http.Error(w, `{"error":"missing avatar file"}`, http.StatusBadRequest)
		return
	}
	defer file.Close()

	ct := header.Header.Get("Content-Type")
	if !allowedTypes[ct] {
		http.Error(w, `{"error":"unsupported image type"}`, http.StatusBadRequest)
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
		http.Error(w, `{"error":"failed to decode image"}`, http.StatusBadRequest)
		return
	}

	bounds := src.Bounds()
	if bounds.Dx() > 4096 || bounds.Dy() > 4096 {
		http.Error(w, `{"error":"image too large (max 4096x4096)"}`, http.StatusBadRequest)
		return
	}

	dst := image.NewRGBA(image.Rect(0, 0, 256, 256))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, bounds, draw.Over, nil)

	filename := user.ID + ".png"
	outPath := filepath.Join(h.uploadDir, filename)

	f, err := os.Create(outPath)
	if err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}
	defer f.Close()

	if err := png.Encode(f, dst); err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	if err := h.users.SetAvatarPath(user.ID, filename); err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	updated, err := h.users.GetByID(user.ID)
	if err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, updated)
}

func (h *AvatarHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		http.Error(w, `{"error":"not authenticated"}`, http.StatusUnauthorized)
		return
	}

	filename := user.ID + ".png"
	outPath := filepath.Join(h.uploadDir, filename)
	_ = os.Remove(outPath)

	if err := h.users.SetAvatarPath(user.ID, ""); err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	updated, err := h.users.GetByID(user.ID)
	if err != nil {
		http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, updated)
}

func (h *AvatarHandler) ServeStatic() http.HandlerFunc {
	fs := http.StripPrefix("/api/avatars/", http.FileServer(http.Dir(h.uploadDir)))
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
