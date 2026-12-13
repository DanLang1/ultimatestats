package httpapi

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/DanLang1/ustat-api/internal/db"
	"github.com/DanLang1/ustat-api/internal/shares"
	"github.com/DanLang1/ustat-api/internal/showcase"
)

const (
	gamePayload  = `{"type":"game","data":{"id":"g1"}}`
	showcaseUUID = "6f1c2a9e-3b4d-4e5f-8a6b-7c8d9e0f1a2b"
)

// fakeStore backs both services; its zero value is a healthy, empty database.
type fakeStore struct {
	tableBytes      int64
	insertErr       error
	viewPayload     json.RawMessage
	viewErr         error
	showcaseGames   []db.ListPublishedShowcaseGamesRow
	showcasePayload json.RawMessage
	showcaseErr     error
	importedRows    int64
}

func (f *fakeStore) SharesTableBytes(context.Context) (int64, error) { return f.tableBytes, nil }

func (f *fakeStore) InsertShare(context.Context, db.InsertShareParams) error { return f.insertErr }

func (f *fakeStore) ViewShare(context.Context, string) (json.RawMessage, error) {
	return f.viewPayload, f.viewErr
}

func (f *fakeStore) ListPublishedShowcaseGames(context.Context) ([]db.ListPublishedShowcaseGamesRow, error) {
	return f.showcaseGames, nil
}

func (f *fakeStore) GetPublishedShowcasePayload(context.Context, pgtype.UUID) (json.RawMessage, error) {
	return f.showcasePayload, f.showcaseErr
}

func (f *fakeStore) RecordShowcaseImport(context.Context, pgtype.UUID) (int64, error) {
	return f.importedRows, nil
}

type fakePinger struct {
	err error
}

func (p fakePinger) Ping(context.Context) error { return p.err }

func newTestRoutes(store *fakeStore, pinger fakePinger) http.Handler {
	server := NewServer(
		shares.NewService(store),
		showcase.NewService(store),
		pinger,
		"https://u-stat.app/s",
		slog.New(slog.DiscardHandler),
	)
	return server.Routes()
}

func serve(t *testing.T, routes http.Handler, method, target, body string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), method, target, strings.NewReader(body))
	response := httptest.NewRecorder()
	routes.ServeHTTP(response, request)
	return response
}

func decodeJSON[T any](t *testing.T, response *httptest.ResponseRecorder) T {
	t.Helper()
	var body T
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("response body %q is not JSON: %v", response.Body.String(), err)
	}
	return body
}

func TestErrorStatuses(t *testing.T) {
	oversizedBody := strings.Repeat("x", shares.MaxPayloadBytes+1)

	for name, tc := range map[string]struct {
		store      *fakeStore
		pinger     fakePinger
		method     string
		target     string
		body       string
		wantStatus int
		wantError  string
	}{
		"health: database down": {
			&fakeStore{}, fakePinger{err: errors.New("down")},
			http.MethodGet, "/health", "", http.StatusServiceUnavailable, "database_unavailable",
		},
		"create: invalid payload": {
			&fakeStore{}, fakePinger{},
			http.MethodPost, "/shares", `{"type":"game","data":null}`, http.StatusBadRequest, "invalid_payload",
		},
		"create: body over the upload cap": {
			&fakeStore{}, fakePinger{},
			http.MethodPost, "/shares", oversizedBody, http.StatusRequestEntityTooLarge, "too_large",
		},
		"create: storage full": {
			&fakeStore{tableBytes: shares.MaxTableBytes}, fakePinger{},
			http.MethodPost, "/shares", gamePayload, http.StatusServiceUnavailable, "storage_full",
		},
		"create: unexpected database error": {
			&fakeStore{insertErr: errors.New("connection reset")}, fakePinger{},
			http.MethodPost, "/shares", gamePayload, http.StatusInternalServerError, "internal",
		},
		"view share: unknown ID": {
			&fakeStore{viewErr: pgx.ErrNoRows}, fakePinger{},
			http.MethodGet, "/shares/zzzzzz", "", http.StatusNotFound, "not_found",
		},
		"view share: malformed ID": {
			&fakeStore{}, fakePinger{},
			http.MethodGet, "/shares/NOT-AN-ID", "", http.StatusNotFound, "not_found",
		},
		"showcase payload: unpublished": {
			&fakeStore{showcaseErr: pgx.ErrNoRows}, fakePinger{},
			http.MethodGet, "/showcase/" + showcaseUUID, "", http.StatusNotFound, "not_found",
		},
		"showcase import: unpublished": {
			&fakeStore{importedRows: 0}, fakePinger{},
			http.MethodPost, "/showcase/" + showcaseUUID + "/imports", "", http.StatusNotFound, "not_found",
		},
	} {
		t.Run(name, func(t *testing.T) {
			response := serve(t, newTestRoutes(tc.store, tc.pinger), tc.method, tc.target, tc.body)
			if response.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body %q)", response.Code, tc.wantStatus, response.Body.String())
			}
			if got := decodeJSON[errorResponse](t, response).Error; got != tc.wantError {
				t.Fatalf("error = %q, want %q", got, tc.wantError)
			}
		})
	}
}

func TestHealthReportsNoContentWhenDatabaseAnswers(t *testing.T) {
	response := serve(t, newTestRoutes(&fakeStore{}, fakePinger{}), http.MethodGet, "/health", "")
	if response.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", response.Code)
	}
}

func TestCreateShareReturnsIDAndURL(t *testing.T) {
	response := serve(t, newTestRoutes(&fakeStore{}, fakePinger{}), http.MethodPost, "/shares", gamePayload)
	if response.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201 (body %q)", response.Code, response.Body.String())
	}
	share := decodeJSON[createShareResponse](t, response)
	if len(share.ID) != 6 || share.URL != "https://u-stat.app/s/game/"+share.ID {
		t.Fatalf("share = %+v", share)
	}
}

func TestShowcaseListMatchesAppFieldNames(t *testing.T) {
	store := &fakeStore{showcaseGames: []db.ListPublishedShowcaseGamesRow{{
		ID:          showcaseUUID,
		GameID:      "g1",
		GameType:    "game",
		Title:       "USA vs Canada",
		Tags:        []string{},
		CreatedAt:   time.Date(2026, 3, 28, 19, 30, 0, 0, time.UTC),
		ImportCount: 84,
	}}}
	response := serve(t, newTestRoutes(store, fakePinger{}), http.MethodGet, "/showcase", "")

	want := `[{"id":"` + showcaseUUID + `","game_id":"g1","game_type":"game","title":"USA vs Canada",` +
		`"description":null,"tags":[],"created_at":"2026-03-28T19:30:00Z","import_count":84}]`
	if got := strings.TrimSpace(response.Body.String()); got != want {
		t.Fatalf("body = %s\nwant   %s", got, want)
	}
}

func TestShowcaseListIsEmptyArrayWhenNothingIsPublished(t *testing.T) {
	response := serve(t, newTestRoutes(&fakeStore{}, fakePinger{}), http.MethodGet, "/showcase", "")
	if got := strings.TrimSpace(response.Body.String()); got != "[]" {
		t.Fatalf("body = %s, want []", got)
	}
}

func TestShowcasePayloadAndImport(t *testing.T) {
	routes := newTestRoutes(
		&fakeStore{showcasePayload: json.RawMessage(gamePayload), importedRows: 1},
		fakePinger{},
	)

	payload := serve(t, routes, http.MethodGet, "/showcase/"+showcaseUUID, "")
	if payload.Code != http.StatusOK || payload.Body.String() != gamePayload {
		t.Fatalf("payload: status %d, body %q", payload.Code, payload.Body.String())
	}
	imported := serve(t, routes, http.MethodPost, "/showcase/"+showcaseUUID+"/imports", "")
	if imported.Code != http.StatusNoContent {
		t.Fatalf("import: status %d, want 204", imported.Code)
	}
}

// A share payload large and repetitive enough to compress, like a real advanced game.
func largePayload() json.RawMessage {
	actions := bytes.Repeat([]byte(`{"kind":"throw","result":"completion","sideId":"focus"},`), 500)
	return json.RawMessage(`{"type":"advanced-game","data":{"actions":[` + string(actions) + `{}]}}`)
}

func TestShareViewIsGzippedWhenClientAcceptsIt(t *testing.T) {
	payload := largePayload()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/shares/abc123", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	response := httptest.NewRecorder()

	newTestRoutes(&fakeStore{viewPayload: payload}, fakePinger{}).ServeHTTP(response, request)

	if got := response.Header().Get("Content-Encoding"); got != "gzip" {
		t.Fatalf("Content-Encoding = %q, want gzip", got)
	}
	if response.Body.Len() >= len(payload)/4 {
		t.Fatalf("compressed body is %d bytes for a %d-byte payload", response.Body.Len(), len(payload))
	}
	reader, err := gzip.NewReader(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := io.ReadAll(reader)
	if err != nil {
		t.Fatal(err)
	}
	if err := reader.Close(); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(decoded, payload) {
		t.Fatal("decompressed body differs from the stored payload")
	}
}

func TestShareViewIsPlainWithoutAcceptEncoding(t *testing.T) {
	payload := largePayload()
	response := serve(t, newTestRoutes(&fakeStore{viewPayload: payload}, fakePinger{}), http.MethodGet, "/shares/abc123", "")

	if got := response.Header().Get("Content-Encoding"); got != "" {
		t.Fatalf("Content-Encoding = %q, want none", got)
	}
	if !bytes.Equal(response.Body.Bytes(), payload) {
		t.Fatal("plain body differs from the stored payload")
	}
}
