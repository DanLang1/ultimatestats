package httpapi

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

const (
	maxSharesPerClientPerHour = 100
	shareRateLimitWindow      = time.Hour
	// One IPv6 subscriber usually holds a whole /64, so a client could otherwise rotate addresses.
	ipv6ClientPrefixBits = 64
)

// clientRateLimiter allows each client a fixed number of requests per window, counted from the
// client's first request in that window.
//
// Counts live in memory, so each Cloud Run instance keeps its own and they reset when an instance
// stops. That is enough to stop one script from filling the share table; it does not stop someone
// rotating through many addresses.
type clientRateLimiter struct {
	limit  int
	window time.Duration
	now    func() time.Time

	mu        sync.Mutex
	clients   map[string]clientWindow
	nextSweep time.Time
}

type clientWindow struct {
	start time.Time
	count int
}

func newClientRateLimiter(limit int, window time.Duration) *clientRateLimiter {
	return &clientRateLimiter{
		limit:   limit,
		window:  window,
		now:     time.Now,
		clients: map[string]clientWindow{},
	}
}

// allow records a request from client and reports whether it is within the limit.
func (l *clientRateLimiter) allow(client string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	l.forgetExpiredClients(now)

	current, seen := l.clients[client]
	windowExpired := now.Sub(current.start) >= l.window
	if !seen || windowExpired {
		l.clients[client] = clientWindow{start: now, count: 1}
		return true
	}
	if current.count >= l.limit {
		return false
	}
	current.count++
	l.clients[client] = current
	return true
}

// forgetExpiredClients runs at most once per window, so memory holds about two windows of clients.
func (l *clientRateLimiter) forgetExpiredClients(now time.Time) {
	if now.Before(l.nextSweep) {
		return
	}
	for client, current := range l.clients {
		if now.Sub(current.start) >= l.window {
			delete(l.clients, client)
		}
	}
	l.nextSweep = now.Add(l.window)
}

// clientKey identifies the caller for rate limiting.
//
// Cloud Run's front end appends the address it saw to X-Forwarded-For, so only the rightmost entry is
// trustworthy: anything to its left came from the client and can be forged. Without the header, as
// in local runs and tests, it uses the connection's address.
func clientKey(r *http.Request) string {
	address := rightmostForwardedFor(r)
	if address == "" {
		address, _, _ = net.SplitHostPort(r.RemoteAddr)
	}
	ip, err := netip.ParseAddr(address)
	if err != nil {
		return address
	}
	ip = ip.Unmap()
	if ip.Is6() {
		prefix, _ := ip.Prefix(ipv6ClientPrefixBits)
		return prefix.String()
	}
	return ip.String()
}

func rightmostForwardedFor(r *http.Request) string {
	headers := r.Header.Values("X-Forwarded-For")
	if len(headers) == 0 {
		return ""
	}
	entries := strings.Split(headers[len(headers)-1], ",")
	return strings.TrimSpace(entries[len(entries)-1])
}
