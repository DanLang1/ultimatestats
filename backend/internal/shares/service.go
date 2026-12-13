// Package shares creates and serves share links: immutable snapshots of games or teams that the app
// uploads as one JSON payload and recipients fetch by a six-character ID.
package shares

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"regexp"

	"github.com/jackc/pgx/v5"

	"github.com/DanLang1/ustat-api/internal/db"
)

const (
	// MaxPayloadBytes caps the request body near the database's `payload_size_limit` constraint, which
	// measures stored jsonb rather than request bytes.
	MaxPayloadBytes = 4 << 20
	// MaxTableBytes bounds total storage regardless of per-payload size.
	MaxTableBytes = 1 << 30

	idAlphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
	idLength   = 6
)

var (
	ErrInvalidPayload = errors.New("invalid payload")
	ErrStorageFull    = errors.New("share storage limit reached")
	ErrNotFound       = errors.New("share not found")
)

// PayloadType is the kind of record a share holds; it matches `SharedPayload['type']` in the app's
// lib/sharing/types.ts.
type PayloadType string

var payloadTypes = map[PayloadType]bool{
	"game":           true,
	"games":          true,
	"advanced-game":  true,
	"advanced-games": true,
	"team":           true,
}

var shareIDPattern = regexp.MustCompile(`^[a-z0-9]{6}$`)

// Store is the subset of generated queries the service needs; *db.Queries satisfies it.
type Store interface {
	SharesTableBytes(ctx context.Context) (int64, error)
	InsertShare(ctx context.Context, arg db.InsertShareParams) error
	ViewShare(ctx context.Context, id string) (json.RawMessage, error)
}

type Service struct {
	store Store
}

func NewService(store Store) *Service {
	return &Service{store: store}
}

type Share struct {
	ID   string
	Type PayloadType
}

// Create stores a payload after checking its envelope and the storage limit. Per-client rate limiting
// happens in the HTTP layer, which knows the caller's address.
// Deep validation of the game data stays in the app, which validates on both upload and import.
func (s *Service) Create(ctx context.Context, payload json.RawMessage) (Share, error) {
	payloadType, err := readPayloadType(payload)
	if err != nil {
		return Share{}, err
	}
	if err := s.checkStorage(ctx); err != nil {
		return Share{}, err
	}

	// A collision among 36^6 IDs is rare enough that it fails like any other insert error.
	id, err := generateID()
	if err != nil {
		return Share{}, fmt.Errorf("generate share id: %w", err)
	}
	err = s.store.InsertShare(ctx, db.InsertShareParams{
		ID:      id,
		Type:    string(payloadType),
		Payload: payload,
	})
	if err != nil {
		return Share{}, fmt.Errorf("insert share: %w", err)
	}
	return Share{ID: id, Type: payloadType}, nil
}

// View returns a live share's payload and counts the view.
func (s *Service) View(ctx context.Context, id string) (json.RawMessage, error) {
	if !shareIDPattern.MatchString(id) {
		return nil, ErrNotFound
	}
	payload, err := s.store.ViewShare(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("view share: %w", err)
	}
	return payload, nil
}

func (s *Service) checkStorage(ctx context.Context) error {
	tableBytes, err := s.store.SharesTableBytes(ctx)
	if err != nil {
		return fmt.Errorf("measure share storage: %w", err)
	}
	if tableBytes >= MaxTableBytes {
		return ErrStorageFull
	}
	return nil
}

func readPayloadType(payload json.RawMessage) (PayloadType, error) {
	var envelope struct {
		Type PayloadType     `json:"type"`
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(payload, &envelope); err != nil {
		return "", fmt.Errorf("%w: %w", ErrInvalidPayload, err)
	}
	if !payloadTypes[envelope.Type] {
		return "", fmt.Errorf("%w: unsupported type %q", ErrInvalidPayload, envelope.Type)
	}
	// json.RawMessage keeps a literal `null`, so check for it as well as an absent field.
	if len(envelope.Data) == 0 || bytes.Equal(envelope.Data, []byte("null")) {
		return "", fmt.Errorf("%w: missing data", ErrInvalidPayload)
	}
	return envelope.Type, nil
}

func generateID() (string, error) {
	id := make([]byte, idLength)
	alphabetSize := big.NewInt(int64(len(idAlphabet)))
	for i := range id {
		n, err := rand.Int(rand.Reader, alphabetSize)
		if err != nil {
			return "", err
		}
		id[i] = idAlphabet[n.Int64()]
	}
	return string(id), nil
}
