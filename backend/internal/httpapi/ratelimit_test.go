package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func newTestLimiter(limit int) (*clientRateLimiter, *time.Time) {
	clock := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	limiter := newClientRateLimiter(limit, time.Hour)
	limiter.now = func() time.Time { return clock }
	return limiter, &clock
}

func TestLimiterBlocksClientPastLimitUntilWindowEnds(t *testing.T) {
	limiter, clock := newTestLimiter(2)
	for range 2 {
		if !limiter.allow("a") {
			t.Fatal("request within the limit was refused")
		}
	}
	if limiter.allow("a") {
		t.Fatal("request past the limit was allowed")
	}
	if !limiter.allow("b") {
		t.Fatal("another client was limited by the first client's requests")
	}

	*clock = clock.Add(time.Hour)
	if !limiter.allow("a") {
		t.Fatal("client was still limited after the window ended")
	}
}

func TestLimiterForgetsClientsAfterTheirWindow(t *testing.T) {
	limiter, clock := newTestLimiter(2)
	limiter.allow("a")
	*clock = clock.Add(time.Hour)
	limiter.allow("b")
	if _, kept := limiter.clients["a"]; kept {
		t.Fatal("expired client was kept in memory")
	}
}

func TestClientKey(t *testing.T) {
	for name, tc := range map[string]struct {
		forwardedFor []string
		want         string
	}{
		"no header uses the connection address": {nil, "192.0.2.1"},
		"Cloud Run's appended address":          {[]string{"203.0.113.7"}, "203.0.113.7"},
		"forged entries to the left are ignored": {
			[]string{"1.1.1.1, 2.2.2.2, 203.0.113.7"}, "203.0.113.7",
		},
		"last header line wins":     {[]string{"1.1.1.1", "203.0.113.7"}, "203.0.113.7"},
		"IPv6 grouped by /64":       {[]string{"2001:db8:1:2:aaaa::1"}, "2001:db8:1:2::/64"},
		"IPv4-mapped IPv6 unmapped": {[]string{"::ffff:203.0.113.7"}, "203.0.113.7"},
	} {
		t.Run(name, func(t *testing.T) {
			request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/shares", nil)
			for _, value := range tc.forwardedFor {
				request.Header.Add("X-Forwarded-For", value)
			}
			if got := clientKey(request); got != tc.want {
				t.Fatalf("clientKey = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestCreateShareIsRateLimitedPerClient(t *testing.T) {
	routes := newTestRoutes(&fakeStore{}, fakePinger{})
	post := func(clientIP string) *httptest.ResponseRecorder {
		request := httptest.NewRequestWithContext(
			t.Context(), http.MethodPost, "/shares", strings.NewReader(gamePayload),
		)
		request.Header.Set("X-Forwarded-For", clientIP)
		response := httptest.NewRecorder()
		routes.ServeHTTP(response, request)
		return response
	}

	for range maxSharesPerClientPerHour {
		if response := post("203.0.113.7"); response.Code != http.StatusCreated {
			t.Fatalf("status = %d within the limit, want 201", response.Code)
		}
	}
	limited := post("203.0.113.7")
	if limited.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d past the limit, want 429", limited.Code)
	}
	if got := decodeJSON[errorResponse](t, limited).Error; got != "rate_limited" {
		t.Fatalf("error = %q, want rate_limited", got)
	}
	if response := post("198.51.100.9"); response.Code != http.StatusCreated {
		t.Fatalf("another client got status %d, want 201", response.Code)
	}
}
