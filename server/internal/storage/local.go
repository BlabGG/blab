package storage

import (
	"context"
	"os"
	"path/filepath"
)

// Local stores files on the local filesystem.
type Local struct {
	baseDir   string // e.g. "uploads"
	urlPrefix string // e.g. "/api/files"
}

// NewLocal creates a local storage adapter. baseDir is the root directory
// for stored files, urlPrefix is the HTTP path prefix used to serve them.
func NewLocal(baseDir, urlPrefix string) *Local {
	return &Local{baseDir: baseDir, urlPrefix: urlPrefix}
}

func (l *Local) Save(_ context.Context, key string, data []byte, _ string) error {
	dst := filepath.Join(l.baseDir, key)
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}
	return os.WriteFile(dst, data, 0644)
}

func (l *Local) Delete(_ context.Context, key string) error {
	err := os.Remove(filepath.Join(l.baseDir, key))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}

func (l *Local) URL(key string) string {
	return l.urlPrefix + "/" + key
}

// BaseDir returns the root directory so callers can set up an
// http.FileServer for local mode.
func (l *Local) BaseDir() string {
	return l.baseDir
}
