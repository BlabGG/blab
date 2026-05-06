package observability

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"regexp"
	"runtime/debug"
	"strings"
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/getsentry/sentry-go/attribute"
	sentryhttp "github.com/getsentry/sentry-go/http"
	sentryhttpclient "github.com/getsentry/sentry-go/httpclient"
	"github.com/go-chi/chi/v5"
)

var (
	secretQueryPattern = regexp.MustCompile(`(?i)([?&](?:token|access_token|auth|secret|password|key)=)[^&#]+`)
	bearerTokenPattern = regexp.MustCompile(`(?i)(Bearer(?:%20|\s+))[^&#\s]+`)
)

type requestIDKey struct{}

func RequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := newRequestID()
		w.Header().Set("X-Request-ID", id)
		next.ServeHTTP(w, r.WithContext(WithRequestID(r.Context(), id)))
	})
}

func WithRequestID(ctx context.Context, id string) context.Context {
	if id == "" {
		return ctx
	}
	return context.WithValue(ctx, requestIDKey{}, id)
}

func RequestIDFromContext(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

func SentryHTTP(next http.Handler) http.Handler {
	return sentryhttp.New(sentryhttp.Options{}).Handle(next)
}

func RequestLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		SetRequestContext(r.Context())
		next.ServeHTTP(ww, r)

		duration := time.Since(start)
		route := routePattern(r)
		if route != "" {
			SetTransactionRoute(r.Context(), r.Method, route)
		}

		RecordHTTPRequest(r.Context(), r.Method, route, r.URL.Path, ww.status, duration)
		slog.InfoContext(r.Context(), "http request",
			"method", r.Method,
			"path", r.URL.Path,
			"route", route,
			"status", ww.status,
			"duration_ms", duration.Milliseconds(),
			"request_id", RequestIDFromContext(r.Context()),
		)
	})
}

func Recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if recovered := recover(); recovered != nil {
				hub := sentry.GetHubFromContext(r.Context())
				if hub == nil {
					hub = sentry.CurrentHub()
				}
				if hub != nil {
					hub.WithScope(func(scope *sentry.Scope) {
						scope.SetLevel(sentry.LevelFatal)
						scope.SetTag("panic", "true")
						if requestID := RequestIDFromContext(r.Context()); requestID != "" {
							scope.SetTag("request_id", requestID)
						}
						scope.SetContext("panic", sentry.Context{
							"value": fmt.Sprint(recovered),
							"stack": string(debug.Stack()),
						})
						hub.RecoverWithContext(context.WithValue(r.Context(), sentry.RequestContextKey, r), recovered)
					})
				}
				slog.ErrorContext(r.Context(), "http panic recovered",
					"panic", fmt.Sprint(recovered),
					"request_id", RequestIDFromContext(r.Context()),
					"sentry.skip_issue", true,
				)
				http.Error(w, http.StatusText(http.StatusInternalServerError), http.StatusInternalServerError)
			}
		}()

		next.ServeHTTP(w, r)
	})
}

func SetTransactionRoute(ctx context.Context, method, route string) {
	span := sentry.TransactionFromContext(ctx)
	if span == nil || route == "" {
		return
	}
	span.Name = method + " " + route
	span.Source = sentry.SourceRoute
	span.SetData("http.route", route)
	SetRequestContext(ctx, attribute.String("http.route", route))
}

func SetRequestContext(ctx context.Context, attrs ...attribute.Builder) {
	hub := sentry.GetHubFromContext(ctx)
	if hub == nil {
		return
	}
	hub.ConfigureScope(func(scope *sentry.Scope) {
		if requestID := RequestIDFromContext(ctx); requestID != "" {
			scope.SetTag("request_id", requestID)
			scope.SetAttributes(attribute.String("request.id", requestID))
		}
		if len(attrs) > 0 {
			scope.SetAttributes(attrs...)
		}
	})
}

func SetUser(ctx context.Context, id string) {
	if id == "" {
		return
	}
	hub := sentry.GetHubFromContext(ctx)
	if hub == nil {
		return
	}
	hub.ConfigureScope(func(scope *sentry.Scope) {
		scope.SetUser(sentry.User{ID: id})
	})
}

func RecordHTTPRequest(ctx context.Context, method, route, path string, status int, duration time.Duration) {
	if route == "" {
		route = path
	}
	meter := sentry.NewMeter(ctx)
	attrs := []attribute.Builder{
		attribute.String("http.request.method", method),
		attribute.String("http.route", route),
		attribute.Int("http.response.status_code", status),
		attribute.String("http.response.status_class", statusClass(status)),
	}
	meter.Count("http.server.requests", 1, sentry.WithAttributes(attrs...))
	meter.Distribution(
		"http.server.duration",
		float64(duration.Milliseconds()),
		sentry.WithUnit(sentry.UnitMillisecond),
		sentry.WithAttributes(attrs...),
	)
}

func HTTPTransport(original http.RoundTripper) http.RoundTripper {
	return sentryhttpclient.NewSentryRoundTripper(original)
}

func HTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout:   timeout,
		Transport: HTTPTransport(nil),
	}
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	if hj, ok := w.ResponseWriter.(http.Hijacker); ok {
		return hj.Hijack()
	}
	return nil, nil, fmt.Errorf("underlying ResponseWriter does not support Hijack")
}

func (w *statusWriter) Flush() {
	if fl, ok := w.ResponseWriter.(http.Flusher); ok {
		fl.Flush()
	}
}

func (w *statusWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func routePattern(r *http.Request) string {
	if rctx := chi.RouteContext(r.Context()); rctx != nil {
		if pattern := rctx.RoutePattern(); pattern != "" {
			return pattern
		}
	}
	return ""
}

func statusClass(status int) string {
	if status <= 0 {
		return "unknown"
	}
	return fmt.Sprintf("%dxx", status/100)
}

func newRequestID() string {
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil {
		return strings.ReplaceAll(time.Now().UTC().Format("20060102150405.000000000"), ".", "")
	}
	return hex.EncodeToString(b[:])
}
