package observability

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/getsentry/sentry-go"
)

const defaultFlushTimeout = 2 * time.Second

type Config struct {
	ServiceName             string
	DSN                     string
	Environment             string
	Release                 string
	ServerName              string
	LogLevel                slog.Level
	Debug                   bool
	EnableTracing           bool
	TracesSampleRate        float64
	EnableLogs              bool
	EnableMetrics           bool
	SendDefaultPII          bool
	TracePropagationTargets []string
}

func Init(ctx context.Context, cfg Config) error {
	if cfg.ServiceName == "" {
		cfg.ServiceName = "blab-server"
	}
	if cfg.ServerName == "" {
		cfg.ServerName, _ = os.Hostname()
	}
	setDefaultLogger(ctx, cfg, false)

	if strings.TrimSpace(cfg.DSN) == "" {
		slog.Info("sentry disabled", "service", cfg.ServiceName, "reason", "missing dsn")
		return nil
	}

	if cfg.TracesSampleRate < 0 || math.IsNaN(cfg.TracesSampleRate) {
		cfg.TracesSampleRate = 0
	}
	if cfg.TracesSampleRate > 1 {
		cfg.TracesSampleRate = 1
	}

	err := sentry.Init(sentry.ClientOptions{
		Dsn:                     cfg.DSN,
		Environment:             cfg.Environment,
		Release:                 cfg.Release,
		ServerName:              cfg.ServerName,
		Debug:                   cfg.Debug,
		AttachStacktrace:        true,
		SendDefaultPII:          cfg.SendDefaultPII,
		EnableTracing:           cfg.EnableTracing,
		TracesSampleRate:        cfg.TracesSampleRate,
		TracePropagationTargets: cfg.TracePropagationTargets,
		PropagateTraceparent:    true,
		EnableLogs:              cfg.EnableLogs,
		DisableMetrics:          !cfg.EnableMetrics,
		Tags: map[string]string{
			"app":     "blab",
			"service": cfg.ServiceName,
			"surface": cfg.ServiceName,
		},
		BeforeSend: func(event *sentry.Event, hint *sentry.EventHint) *sentry.Event {
			return sanitizeEvent(event, cfg.SendDefaultPII)
		},
		BeforeBreadcrumb: sanitizeBreadcrumb,
	})
	if err != nil {
		return fmt.Errorf("initialize sentry: %w", err)
	}

	setDefaultLogger(ctx, cfg, cfg.EnableLogs)
	slog.Info("sentry enabled",
		"service", cfg.ServiceName,
		"environment", cfg.Environment,
		"release", cfg.Release,
		"tracing", cfg.EnableTracing,
		"logs", cfg.EnableLogs,
		"metrics", cfg.EnableMetrics,
	)
	return nil
}

func Flush(timeout time.Duration) bool {
	if timeout <= 0 {
		timeout = defaultFlushTimeout
	}
	return sentry.Flush(timeout)
}

func ParseLevel(value string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func EnvString(name, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(name)); value != "" {
		return value
	}
	return fallback
}

func EnvBool(name string, fallback bool) bool {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		return fallback
	}
	switch strings.ToLower(value) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

func EnvFloat(name string, fallback float64) float64 {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		return fallback
	}
	n, err := strconv.ParseFloat(value, 64)
	if err != nil || math.IsNaN(n) {
		return fallback
	}
	if n < 0 {
		return 0
	}
	if n > 1 {
		return 1
	}
	return n
}

func EnvCSV(name string) []string {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		return nil
	}
	parts := strings.Split(value, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if item := strings.TrimSpace(part); item != "" {
			out = append(out, item)
		}
	}
	return out
}

type multiHandler []slog.Handler

func (h multiHandler) Enabled(ctx context.Context, level slog.Level) bool {
	for _, handler := range h {
		if handler.Enabled(ctx, level) {
			return true
		}
	}
	return false
}

func (h multiHandler) Handle(ctx context.Context, record slog.Record) error {
	var err error
	for _, handler := range h {
		if handler.Enabled(ctx, record.Level) {
			err = errors.Join(err, handler.Handle(ctx, record))
		}
	}
	return err
}

func (h multiHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	next := make(multiHandler, 0, len(h))
	for _, handler := range h {
		next = append(next, handler.WithAttrs(attrs))
	}
	return next
}

func (h multiHandler) WithGroup(name string) slog.Handler {
	next := make(multiHandler, 0, len(h))
	for _, handler := range h {
		next = append(next, handler.WithGroup(name))
	}
	return next
}

func setDefaultLogger(ctx context.Context, cfg Config, includeSentry bool) {
	text := slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: cfg.LogLevel})
	if !includeSentry {
		slog.SetDefault(slog.New(text))
		return
	}
	slog.SetDefault(slog.New(multiHandler{
		text,
		newSentryLogHandler(ctx, cfg.LogLevel),
	}))
}

func sanitizeEvent(event *sentry.Event, sendDefaultPII bool) *sentry.Event {
	if event == nil {
		return nil
	}
	if event.Request != nil {
		event.Request.URL = redactURL(event.Request.URL)
		event.Request.QueryString = redactURLQuery(event.Request.QueryString)
		for key, value := range event.Request.Headers {
			if isSensitiveKey(key) {
				event.Request.Headers[key] = "[Filtered]"
			} else {
				event.Request.Headers[key] = redactURL(value)
			}
		}
		if !sendDefaultPII {
			event.Request.Cookies = ""
			event.Request.Env = nil
		}
	}
	for i := range event.Breadcrumbs {
		if event.Breadcrumbs[i] != nil {
			event.Breadcrumbs[i] = sanitizeBreadcrumb(event.Breadcrumbs[i], nil)
		}
	}
	return event
}

func sanitizeBreadcrumb(breadcrumb *sentry.Breadcrumb, _ *sentry.BreadcrumbHint) *sentry.Breadcrumb {
	if breadcrumb == nil {
		return nil
	}
	for key, value := range breadcrumb.Data {
		if isSensitiveKey(key) {
			breadcrumb.Data[key] = "[Filtered]"
			continue
		}
		if s, ok := value.(string); ok {
			breadcrumb.Data[key] = redactURL(s)
		}
	}
	return breadcrumb
}

func redactURL(value string) string {
	value = redactURLQuery(value)
	value = bearerTokenPattern.ReplaceAllString(value, "$1[Filtered]")
	return value
}

func redactURLQuery(value string) string {
	return secretQueryPattern.ReplaceAllString(value, "$1[Filtered]")
}

func isSensitiveKey(key string) bool {
	key = strings.ToLower(key)
	return strings.Contains(key, "authorization") ||
		strings.Contains(key, "cookie") ||
		strings.Contains(key, "token") ||
		strings.Contains(key, "secret") ||
		strings.Contains(key, "password") ||
		strings.Contains(key, "private_key")
}
