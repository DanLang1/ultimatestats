package shares

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/DanLang1/ustat-api/internal/db"
)

type fakeStore struct {
	tableBytes  int64
	inserted    []db.InsertShareParams
	viewPayload json.RawMessage
	viewErr     error
}

func (f *fakeStore) SharesTableBytes(context.Context) (int64, error) { return f.tableBytes, nil }

func (f *fakeStore) InsertShare(_ context.Context, arg db.InsertShareParams) error {
	f.inserted = append(f.inserted, arg)
	return nil
}

func (f *fakeStore) ViewShare(context.Context, string) (json.RawMessage, error) {
	return f.viewPayload, f.viewErr
}

var advancedGamesPayload = json.RawMessage(`{"type":"advanced-games","data":[{"id":"g1"}]}`)

func TestCreateStoresPayloadUnderGeneratedID(t *testing.T) {
	store := &fakeStore{}
	share, err := NewService(store).Create(t.Context(), advancedGamesPayload)
	if err != nil {
		t.Fatal(err)
	}
	if !shareIDPattern.MatchString(share.ID) || share.Type != "advanced-games" {
		t.Fatalf("share = %+v", share)
	}
	if got := store.inserted[0]; got.ID != share.ID || got.Type != "advanced-games" {
		t.Fatalf("inserted = %+v, want ID %q", got, share.ID)
	}
}

func TestCreateRejectsInvalidEnvelope(t *testing.T) {
	for name, payload := range map[string]string{
		"not json":         `{`,
		"unsupported type": `{"type":"tournament","data":{}}`,
		"missing data":     `{"type":"game"}`,
		"null data":        `{"type":"game","data":null}`,
	} {
		t.Run(name, func(t *testing.T) {
			store := &fakeStore{}
			_, err := NewService(store).Create(t.Context(), json.RawMessage(payload))
			if !errors.Is(err, ErrInvalidPayload) {
				t.Fatalf("err = %v, want ErrInvalidPayload", err)
			}
			if len(store.inserted) != 0 {
				t.Fatal("invalid payload was inserted")
			}
		})
	}
}

func TestCreateRefusesWhenStorageIsFull(t *testing.T) {
	store := &fakeStore{tableBytes: MaxTableBytes}
	_, err := NewService(store).Create(t.Context(), advancedGamesPayload)
	if !errors.Is(err, ErrStorageFull) {
		t.Fatalf("err = %v, want ErrStorageFull", err)
	}
	if len(store.inserted) != 0 {
		t.Fatal("share was inserted past the storage limit")
	}
}

func TestViewReportsMissingShareAsNotFound(t *testing.T) {
	for name, id := range map[string]string{"malformed id": "../etc", "unknown id": "zzzzzz"} {
		t.Run(name, func(t *testing.T) {
			service := NewService(&fakeStore{viewErr: pgx.ErrNoRows})
			if _, err := service.View(t.Context(), id); !errors.Is(err, ErrNotFound) {
				t.Fatalf("err = %v, want ErrNotFound", err)
			}
		})
	}
}
