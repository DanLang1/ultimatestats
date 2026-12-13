// Package httpapi exposes the backend's HTTP routes.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/klauspost/compress/gzhttp"

	"github.com/DanLang1/ustat-api/internal/shares"
	"github.com/DanLang1/ustat-api/internal/showcase"
)

// healthPingTimeout keeps a stuck database from piling up health-check requests.
const healthPingTimeout = 3 * time.Second

type Pinger interface {
	Ping(ctx context.Context) error
}

type Server struct {
	shares       *shares.Service
	showcase     *showcase.Service
	db           Pinger
	shareBaseURL string
	shareLimiter *clientRateLimiter
	log          *slog.Logger
}

func NewServer(
	sharesService *shares.Service,
	showcaseService *showcase.Service,
	db Pinger,
	shareBaseURL string,
	log *slog.Logger,
) *Server {
	return &Server{
		shares:       sharesService,
		showcase:     showcaseService,
		db:           db,
		shareBaseURL: shareBaseURL,
		shareLimiter: newClientRateLimiter(maxSharesPerClientPerHour, shareRateLimitWindow),
		log:          log,
	}
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.handleHealth)
	mux.HandleFunc("POST /shares", s.handleCreateShare)
	mux.HandleFunc("GET /shares/{id}", s.handleViewShare)
	mux.HandleFunc("GET /showcase", s.handleListShowcase)
	mux.HandleFunc("GET /showcase/{id}", s.handleShowcasePayload)
	mux.HandleFunc("POST /showcase/{id}/imports", s.handleRecordShowcaseImport)
	// Share payloads are large, repetitive JSON: gzip cuts advanced-game downloads by about 8x.
	// Clients that send Accept-Encoding get compressed bodies over gzhttp's minimum size.
	return gzhttp.GzipHandler(mux)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), healthPingTimeout)
	defer cancel()
	if err := s.db.Ping(ctx); err != nil {
		s.log.Error("health check failed", "error", err)
		writeError(w, http.StatusServiceUnavailable, "database_unavailable")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type createShareResponse struct {
	ID  string `json:"id"`
	URL string `json:"url"`
}

func (s *Server) handleCreateShare(w http.ResponseWriter, r *http.Request) {
	if !s.shareLimiter.allow(clientKey(r)) {
		writeError(w, http.StatusTooManyRequests, "rate_limited")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, shares.MaxPayloadBytes))
	if _, isTooLarge := errors.AsType[*http.MaxBytesError](err); isTooLarge {
		writeError(w, http.StatusRequestEntityTooLarge, "too_large")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "unreadable_body")
		return
	}

	share, err := s.shares.Create(r.Context(), body)
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, createShareResponse{
		ID:  share.ID,
		URL: s.shareBaseURL + "/" + string(share.Type) + "/" + share.ID,
	})
}

func (s *Server) handleViewShare(w http.ResponseWriter, r *http.Request) {
	payload, err := s.shares.View(r.Context(), r.PathValue("id"))
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	writeStoredJSON(w, payload)
}

func (s *Server) writeServiceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, shares.ErrInvalidPayload):
		writeError(w, http.StatusBadRequest, "invalid_payload")
	case errors.Is(err, shares.ErrStorageFull):
		writeError(w, http.StatusServiceUnavailable, "storage_full")
	case errors.Is(err, shares.ErrNotFound), errors.Is(err, showcase.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found")
	default:
		s.log.Error("request failed", "error", err)
		writeError(w, http.StatusInternalServerError, "internal")
	}
}

type errorResponse struct {
	Error string `json:"error"`
}

func writeError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, errorResponse{Error: code})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// writeStoredJSON serves a payload read from a Postgres jsonb column as-is.
func writeStoredJSON(w http.ResponseWriter, payload json.RawMessage) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	// Served as JSON that browsers may not sniff as HTML.
	_, _ = w.Write(payload) //nolint:gosec // G705 false positive, see above.
}
