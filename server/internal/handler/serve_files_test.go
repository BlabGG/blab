package handler

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path"
	"path/filepath"
	"testing"

	"github.com/dlett/blab/server/internal/storage"
)

func TestServeFilesUsesImmutableCacheAndValidatorsForFingerprintUpload(t *testing.T) {
	baseDir := t.TempDir()
	key := path.Join("avatars", "user_1", "1712345678901234567", "128.jpg")
	writeServedFile(t, baseDir, key, []byte("avatar"))

	handler := ServeFiles("/api/files/", baseDir)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/files/"+key, nil)
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
	if got := rec.Header().Get("Cache-Control"); got != storage.CacheControlImmutableMedia {
		t.Fatalf("Cache-Control = %q, want %q", got, storage.CacheControlImmutableMedia)
	}
	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatal("expected ETag")
	}
	if rec.Header().Get("Last-Modified") == "" {
		t.Fatal("expected Last-Modified")
	}

	conditional := httptest.NewRecorder()
	conditionalReq := httptest.NewRequest(http.MethodGet, "/api/files/"+key, nil)
	conditionalReq.Header.Set("If-None-Match", etag)
	handler.ServeHTTP(conditional, conditionalReq)
	if conditional.Code != http.StatusNotModified {
		t.Fatalf("conditional status = %d, want %d", conditional.Code, http.StatusNotModified)
	}
}

func TestServeFilesKeepsLegacyUploadsShortCached(t *testing.T) {
	baseDir := t.TempDir()
	key := "avatars/user_1.png"
	writeServedFile(t, baseDir, key, []byte("legacy avatar"))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/files/"+key, nil)
	ServeFiles("/api/files/", baseDir).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
	if got := rec.Header().Get("Cache-Control"); got != storage.CacheControlMutableMedia {
		t.Fatalf("Cache-Control = %q, want %q", got, storage.CacheControlMutableMedia)
	}
}

func TestServeFilesUsesImmutableCacheForMessageAttachments(t *testing.T) {
	baseDir := t.TempDir()
	key := path.Join("message-attachments", "room_1", "user_1", "1712345678901234567", "0-video.mp4")
	writeServedFile(t, baseDir, key, []byte("video"))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/files/"+key, nil)
	ServeFiles("/api/files/", baseDir).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
	if got := rec.Header().Get("Cache-Control"); got != storage.CacheControlImmutableMedia {
		t.Fatalf("Cache-Control = %q, want %q", got, storage.CacheControlImmutableMedia)
	}
	if got := rec.Header().Get("Content-Disposition"); got != "" {
		t.Fatalf("Content-Disposition = %q, want empty for previewable media", got)
	}
}

func TestServeFilesPromptsDownloadForMessageFiles(t *testing.T) {
	baseDir := t.TempDir()
	key := path.Join("message-attachments", "room_1", "user_1", "1712345678901234567", "0-report.pdf")
	writeServedFile(t, baseDir, key, []byte("%PDF"))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/files/"+key, nil)
	ServeFiles("/api/files/", baseDir).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
	if got := rec.Header().Get("Content-Disposition"); got == "" {
		t.Fatal("expected Content-Disposition")
	}
}

func writeServedFile(t *testing.T, baseDir, key string, data []byte) {
	t.Helper()
	filePath := filepath.Join(baseDir, filepath.FromSlash(key))
	if err := os.MkdirAll(filepath.Dir(filePath), 0755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.WriteFile(filePath, data, 0644); err != nil {
		t.Fatalf("write file: %v", err)
	}
}
