package observability

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/getsentry/sentry-go"
)

type sentryLogHandler struct {
	ctx    context.Context
	level  slog.Level
	attrs  []slog.Attr
	groups []string
}

type flattenedAttr struct {
	key   string
	value any
}

func newSentryLogHandler(ctx context.Context, level slog.Level) slog.Handler {
	return &sentryLogHandler{ctx: ctx, level: level}
}

func (h *sentryLogHandler) Enabled(_ context.Context, level slog.Level) bool {
	return level >= h.level
}

func (h *sentryLogHandler) Handle(ctx context.Context, record slog.Record) error {
	if ctx == nil {
		ctx = h.ctx
	}
	attrs, firstErr := flattenRecordAttrs(record, h.attrs, h.groups)
	emitSentryLog(ctx, record, attrs)
	if record.Level >= slog.LevelError && !skipIssue(attrs) {
		captureLogIssue(ctx, record, attrs, firstErr)
	}
	return nil
}

func (h *sentryLogHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	next := *h
	next.attrs = append(append([]slog.Attr{}, h.attrs...), attrs...)
	return &next
}

func (h *sentryLogHandler) WithGroup(name string) slog.Handler {
	if name == "" {
		return h
	}
	next := *h
	next.groups = append(append([]string{}, h.groups...), name)
	return &next
}

func emitSentryLog(ctx context.Context, record slog.Record, attrs []flattenedAttr) {
	logger := sentry.NewLogger(ctx)
	entry := sentryLogEntry(logger, record.Level).WithCtx(ctx)
	for _, attr := range attrs {
		entry = addLogEntryAttr(entry, attr.key, attr.value)
	}
	entry.Emit(record.Message)
}

func captureLogIssue(ctx context.Context, record slog.Record, attrs []flattenedAttr, err error) {
	hub := sentry.GetHubFromContext(ctx)
	if hub == nil {
		hub = sentry.CurrentHub()
	}
	if hub == nil {
		return
	}

	contextValues := make(sentry.Context, len(attrs)+2)
	contextValues["message"] = record.Message
	contextValues["level"] = record.Level.String()
	for _, attr := range attrs {
		if isSensitiveKey(attr.key) {
			contextValues[attr.key] = "[Filtered]"
		} else {
			contextValues[attr.key] = attr.value
		}
	}

	hub.WithScope(func(scope *sentry.Scope) {
		scope.SetLevel(sentryLevel(record.Level))
		scope.SetContext("log", contextValues)
		if requestID := RequestIDFromContext(ctx); requestID != "" {
			scope.SetTag("request_id", requestID)
		}
		if err != nil {
			hub.CaptureException(err)
			return
		}
		hub.CaptureMessage(record.Message)
	})
}

func sentryLogEntry(logger sentry.Logger, level slog.Level) sentry.LogEntry {
	switch {
	case level < slog.LevelDebug:
		return logger.Trace()
	case level < slog.LevelInfo:
		return logger.Debug()
	case level < slog.LevelWarn:
		return logger.Info()
	case level < slog.LevelError:
		return logger.Warn()
	default:
		return logger.Error()
	}
}

func sentryLevel(level slog.Level) sentry.Level {
	switch {
	case level < slog.LevelDebug:
		return sentry.LevelDebug
	case level < slog.LevelInfo:
		return sentry.LevelDebug
	case level < slog.LevelWarn:
		return sentry.LevelInfo
	case level < slog.LevelError:
		return sentry.LevelWarning
	default:
		return sentry.LevelError
	}
}

func addLogEntryAttr(entry sentry.LogEntry, key string, value any) sentry.LogEntry {
	if key == "" {
		return entry
	}
	if isSensitiveKey(key) {
		return entry.String(key, "[Filtered]")
	}
	switch v := value.(type) {
	case string:
		return entry.String(key, redactURL(v))
	case bool:
		return entry.Bool(key, v)
	case int:
		return entry.Int(key, v)
	case int64:
		return entry.Int64(key, v)
	case int32:
		return entry.Int64(key, int64(v))
	case int16:
		return entry.Int64(key, int64(v))
	case int8:
		return entry.Int64(key, int64(v))
	case uint:
		return entry.String(key, strconv.FormatUint(uint64(v), 10))
	case uint64:
		return entry.String(key, strconv.FormatUint(v, 10))
	case uint32:
		return entry.Int64(key, int64(v))
	case uint16:
		return entry.Int64(key, int64(v))
	case uint8:
		return entry.Int64(key, int64(v))
	case float64:
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return entry.String(key, fmt.Sprint(v))
		}
		return entry.Float64(key, v)
	case float32:
		return addLogEntryAttr(entry, key, float64(v))
	case time.Duration:
		return entry.String(key, v.String())
	case time.Time:
		return entry.String(key, v.Format(time.RFC3339Nano))
	case error:
		return entry.String(key, v.Error())
	case []string:
		return entry.StringSlice(key, v)
	case []int64:
		return entry.Int64Slice(key, v)
	case []float64:
		return entry.Float64Slice(key, v)
	case []bool:
		return entry.BoolSlice(key, v)
	default:
		return entry.String(key, fmt.Sprint(v))
	}
}

func flattenRecordAttrs(record slog.Record, handlerAttrs []slog.Attr, groups []string) ([]flattenedAttr, error) {
	var out []flattenedAttr
	var firstErr error
	for _, attr := range handlerAttrs {
		flattenAttr(groups, attr, &out, &firstErr)
	}
	record.Attrs(func(attr slog.Attr) bool {
		flattenAttr(groups, attr, &out, &firstErr)
		return true
	})
	return out, firstErr
}

func flattenAttr(groups []string, attr slog.Attr, out *[]flattenedAttr, firstErr *error) {
	attr.Value = attr.Value.Resolve()
	if attr.Key == "" && attr.Value.Kind() != slog.KindGroup {
		return
	}
	key := joinAttrKey(groups, attr.Key)

	if err, ok := attr.Value.Any().(error); ok && *firstErr == nil {
		*firstErr = err
	}

	switch attr.Value.Kind() {
	case slog.KindGroup:
		nextGroups := groups
		if attr.Key != "" {
			nextGroups = append(append([]string{}, groups...), attr.Key)
		}
		for _, child := range attr.Value.Group() {
			flattenAttr(nextGroups, child, out, firstErr)
		}
	case slog.KindString:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.String()})
	case slog.KindBool:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.Bool()})
	case slog.KindInt64:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.Int64()})
	case slog.KindUint64:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.Uint64()})
	case slog.KindFloat64:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.Float64()})
	case slog.KindDuration:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.Duration()})
	case slog.KindTime:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.Time()})
	case slog.KindAny:
		value := attr.Value.Any()
		if err, ok := value.(error); ok {
			if *firstErr == nil {
				*firstErr = err
			}
			*out = append(*out, flattenedAttr{key: key, value: err})
		} else {
			*out = append(*out, flattenedAttr{key: key, value: value})
		}
	default:
		*out = append(*out, flattenedAttr{key: key, value: attr.Value.String()})
	}
}

func joinAttrKey(groups []string, key string) string {
	parts := make([]string, 0, len(groups)+1)
	for _, group := range groups {
		if group != "" {
			parts = append(parts, group)
		}
	}
	if key != "" {
		parts = append(parts, key)
	}
	return strings.Join(parts, ".")
}

func skipIssue(attrs []flattenedAttr) bool {
	for _, attr := range attrs {
		if attr.key != "sentry.skip_issue" {
			continue
		}
		if skip, ok := attr.value.(bool); ok {
			return skip
		}
	}
	return false
}
