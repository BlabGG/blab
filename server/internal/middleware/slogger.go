package middleware

import (
	"net/http"

	"github.com/dlett/blab/server/pkg/observability"
)

// SlogLogger is HTTP request logging middleware using slog.
func SlogLogger(next http.Handler) http.Handler {
	return observability.RequestLogger(next)
}
