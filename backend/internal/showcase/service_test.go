package showcase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/DanLang1/ustat-api/internal/db"
)

const publishedID = "6f1c2a9e-3b4d-4e5f-8a6b-7c8d9e0f1a2b"

type fakeStore struct {
	payloadErr  error
	updatedRows int64
	calls       int
}

func (f *fakeStore) ListPublishedShowcaseGames(context.Context) ([]db.ListPublishedShowcaseGamesRow, error) {
	return nil, nil
}

func (f *fakeStore) GetPublishedShowcasePayload(context.Context, pgtype.UUID) (json.RawMessage, error) {
	f.calls++
	return json.RawMessage(`{"type":"game"}`), f.payloadErr
}

func (f *fakeStore) RecordShowcaseImport(context.Context, pgtype.UUID) (int64, error) {
	f.calls++
	return f.updatedRows, nil
}

func TestPayloadRejectsMalformedIDWithoutQuerying(t *testing.T) {
	store := &fakeStore{}
	if _, err := NewService(store).Payload(t.Context(), "not-a-uuid"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
	if store.calls != 0 {
		t.Fatal("malformed ID reached the database")
	}
}

func TestPayloadReportsUnpublishedGameAsNotFound(t *testing.T) {
	service := NewService(&fakeStore{payloadErr: pgx.ErrNoRows})
	if _, err := service.Payload(t.Context(), publishedID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestRecordImport(t *testing.T) {
	for name, tc := range map[string]struct {
		updatedRows int64
		want        error
	}{
		"published game is counted":   {updatedRows: 1, want: nil},
		"unpublished game is refused": {updatedRows: 0, want: ErrNotFound},
	} {
		t.Run(name, func(t *testing.T) {
			err := NewService(&fakeStore{updatedRows: tc.updatedRows}).RecordImport(t.Context(), publishedID)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}
}
