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
	if original == nil {
		original = http.DefaultTransport
	}
	return sentryRoundTripper{original: original}
}

func HTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout:   timeout,
		Transport: HTTPTransport(nil),
	}
}

type sentryRoundTripper struct {
	original http.RoundTripper
}

func (t sentryRoundTripper) RoundTrip(r *http.Request) (*http.Response, error) {
	if r == nil {
		return t.original.RoundTrip(r)
	}

	ctx := r.Context()
	propagateTraceparent, traceTargets := tracePropagationOptions(ctx)
	shouldPropagate := shouldPropagateTrace(r.URL.String(), traceTargets)

	parentSpan := sentry.SpanFromContext(ctx)
	if parentSpan == nil {
		if shouldPropagate {
			r = requestWithTraceHeaders(r, nil, propagateTraceparent)
		}
		return t.original.RoundTrip(r)
	}

	span := parentSpan.StartChild("http.client", sentry.WithDescription(fmt.Sprintf("%s %s", r.Method, r.URL.Redacted())))
	defer span.Finish()

	span.SetData("http.request.method", r.Method)
	span.SetData("server.address", r.URL.Hostname())
	if port := r.URL.Port(); port != "" {
		span.SetData("server.port", port)
	}
	if shouldPropagate {
		r = requestWithTraceHeaders(r, span, propagateTraceparent)
	}

	resp, err := t.original.RoundTrip(r)
	if err != nil {
		span.Status = sentry.SpanStatusInternalError
		return resp, err
	}
	if resp != nil {
		span.Status = sentry.HTTPtoSpanStatus(resp.StatusCode)
		span.SetData("http.response.status_code", resp.StatusCode)
		span.SetData("http.response_content_length", resp.ContentLength)
	}
	return resp, err
}

func requestWithTraceHeaders(r *http.Request, span *sentry.Span, propagateTraceparent bool) *http.Request {
	next := r.Clone(r.Context())
	if span != nil {
		next.Header.Add(sentry.SentryBaggageHeader, span.ToBaggage())
		next.Header.Add(sentry.SentryTraceHeader, span.ToSentryTrace())
		if propagateTraceparent {
			next.Header.Add(sentry.TraceparentHeader, span.ToTraceparent())
		}
		return next
	}

	if hub := sentry.GetHubFromContext(r.Context()); hub != nil {
		next.Header.Add(sentry.SentryBaggageHeader, hub.GetBaggage())
		next.Header.Add(sentry.SentryTraceHeader, hub.GetTraceparent())
		if propagateTraceparent {
			next.Header.Add(sentry.TraceparentHeader, hub.GetTraceparentW3C())
		}
	}
	return next
}

func tracePropagationOptions(ctx context.Context) (bool, []string) {
	hub := sentry.GetHubFromContext(ctx)
	if hub == nil {
		hub = sentry.CurrentHub()
	}
	if hub == nil || hub.Client() == nil {
		return false, nil
	}
	options := hub.Client().Options()
	return options.PropagateTraceparent, options.TracePropagationTargets
}

func shouldPropagateTrace(requestURL string, targets []string) bool {
	if len(targets) == 0 {
		return true
	}
	for _, target := range targets {
		if target != "" && strings.Contains(requestURL, target) {
			return true
		}
	}
	return false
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
