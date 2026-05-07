package observability

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"strings"

	"github.com/getsentry/sentry-go"
)

var whitespacePattern = regexp.MustCompile(`\s+`)

func StartSpan(ctx context.Context, operation, description string) (context.Context, *sentry.Span) {
	if ctx == nil {
		ctx = context.Background()
	}
	if sentry.SpanFromContext(ctx) == nil {
		return ctx, nil
	}

	span := sentry.StartSpan(
		ctx,
		operation,
		sentry.WithDescription(description),
		sentry.WithSpanOrigin(sentry.SpanOriginManual),
	)
	return span.Context(), span
}

func FinishSpan(span *sentry.Span, err error) {
	if span == nil {
		return
	}
	span.Status = spanStatusForError(err)
	span.Finish()
}

func WithSpan(ctx context.Context, operation, description string, fn func(context.Context) error) (err error) {
	spanCtx, span := StartSpan(ctx, operation, description)
	defer func() {
		FinishSpan(span, err)
	}()
	return fn(spanCtx)
}

func StartSQLSpan(ctx context.Context, system, statement string) (context.Context, *sentry.Span) {
	spanCtx, span := StartSpan(ctx, "db.sql.query", SQLSpanDescription(statement))
	if span == nil {
		return spanCtx, nil
	}
	if system != "" {
		span.SetData("db.system", system)
	}
	if operation := sqlOperation(statement); operation != "" {
		span.SetData("db.operation", operation)
	}
	if normalized := normalizedSQL(statement); normalized != "" {
		span.SetData("db.statement", normalized)
	}
	return spanCtx, span
}

func SQLSpanDescription(statement string) string {
	normalized := normalizedSQL(statement)
	if normalized == "" {
		return "SQL query"
	}
	if len(normalized) > 140 {
		return normalized[:137] + "..."
	}
	return normalized
}

func normalizedSQL(statement string) string {
	return strings.TrimSpace(whitespacePattern.ReplaceAllString(statement, " "))
}

func sqlOperation(statement string) string {
	statement = strings.TrimSpace(statement)
	if statement == "" {
		return ""
	}
	fields := strings.Fields(statement)
	if len(fields) == 0 {
		return ""
	}
	return strings.ToUpper(fields[0])
}

func spanStatusForError(err error) sentry.SpanStatus {
	switch {
	case err == nil:
		return sentry.SpanStatusOK
	case errors.Is(err, context.Canceled):
		return sentry.SpanStatusCanceled
	case errors.Is(err, context.DeadlineExceeded):
		return sentry.SpanStatusDeadlineExceeded
	case errors.Is(err, sql.ErrNoRows):
		return sentry.SpanStatusNotFound
	default:
		return sentry.SpanStatusInternalError
	}
}
