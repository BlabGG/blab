package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/cors"
)

func TestCORSPreflightAllowsSentryTraceHeaders(t *testing.T) {
	handler := cors.Handler(corsOptions())(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("preflight should be handled by CORS middleware")
	}))

	req := httptest.NewRequest(http.MethodOptions, "/api/rooms", nil)
	req.Header.Set("Origin", "https://app.blab.gg")
	req.Header.Set("Access-Control-Request-Method", http.MethodGet)
	req.Header.Set("Access-Control-Request-Headers", "authorization, baggage, content-type, sentry-trace, traceparent")

	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusOK)
	}
	if got := res.Header().Get("Access-Control-Allow-Origin"); got != "https://app.blab.gg" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want %q", got, "https://app.blab.gg")
	}
	if got := res.Header().Get("Access-Control-Allow-Credentials"); got != "true" {
		t.Fatalf("Access-Control-Allow-Credentials = %q, want %q", got, "true")
	}

	allowedHeaders := strings.ToLower(res.Header().Get("Access-Control-Allow-Headers"))
	for _, header := range []string{"authorization", "baggage", "content-type", "sentry-trace", "traceparent"} {
		if !strings.Contains(allowedHeaders, header) {
			t.Fatalf("Access-Control-Allow-Headers = %q, want it to include %q", allowedHeaders, header)
		}
	}
}
