package storage

import (
	"context"
	"os"
	"path/filepath"

	"github.com/dlett/blab/server/pkg/observability"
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

func (l *Local) Save(ctx context.Context, key string, data []byte, _ string) (err error) {
	_, span := observability.StartSpan(ctx, "file.write", "save local file")
	defer func() {
		observability.FinishSpan(span, err)
	}()

	dst := filepath.Join(l.baseDir, key)
	if err = os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}
	if err = os.WriteFile(dst, data, 0644); err != nil {
		return err
	}
	return nil
}

func (l *Local) Delete(ctx context.Context, key string) error {
	_, span := observability.StartSpan(ctx, "file.delete", "delete local file")
	err := os.Remove(filepath.Join(l.baseDir, key))
	if os.IsNotExist(err) {
		observability.FinishSpan(span, nil)
		return nil
	}
	observability.FinishSpan(span, err)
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
