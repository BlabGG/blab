package middleware

import (
	"context"
	"net/http"

	"github.com/dlett/blab/server/pkg/observability"
)

// RequestID adds a unique request ID to each request context and response header.
func RequestID(next http.Handler) http.Handler {
	return observability.RequestID(next)
}

// GetRequestID returns the request ID from the context, or empty string.
func GetRequestID(ctx context.Context) string {
	return observability.RequestIDFromContext(ctx)
}
