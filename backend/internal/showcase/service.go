// Package showcase serves the curated example games that users can browse and import. Games are
// published by hand in the Supabase dashboard; this API only reads them and counts imports.
package showcase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/DanLang1/ustat-api/internal/db"
)

// ErrNotFound covers malformed, unknown, and unpublished showcase IDs alike.
var ErrNotFound = errors.New("showcase game not found")

// Store is the subset of generated queries the service needs; *db.Queries satisfies it.
type Store interface {
	ListPublishedShowcaseGames(ctx context.Context) ([]db.ListPublishedShowcaseGamesRow, error)
	GetPublishedShowcasePayload(ctx context.Context, id pgtype.UUID) (json.RawMessage, error)
	RecordShowcaseImport(ctx context.Context, id pgtype.UUID) (int64, error)
}

type Service struct {
	store Store
}

func NewService(store Store) *Service {
	return &Service{store: store}
}

// List returns published games, most imported first.
func (s *Service) List(ctx context.Context) ([]db.ListPublishedShowcaseGamesRow, error) {
	games, err := s.store.ListPublishedShowcaseGames(ctx)
	if err != nil {
		return nil, fmt.Errorf("list showcase games: %w", err)
	}
	return games, nil
}

// Payload returns a published game's share payload.
func (s *Service) Payload(ctx context.Context, id string) (json.RawMessage, error) {
	gameID, err := parseID(id)
	if err != nil {
		return nil, err
	}
	payload, err := s.store.GetPublishedShowcasePayload(ctx, gameID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get showcase payload: %w", err)
	}
	return payload, nil
}

// RecordImport counts one import of a published game.
func (s *Service) RecordImport(ctx context.Context, id string) error {
	gameID, err := parseID(id)
	if err != nil {
		return err
	}
	updated, err := s.store.RecordShowcaseImport(ctx, gameID)
	if err != nil {
		return fmt.Errorf("record showcase import: %w", err)
	}
	if updated == 0 {
		return ErrNotFound
	}
	return nil
}

func parseID(id string) (pgtype.UUID, error) {
	var gameID pgtype.UUID
	if err := gameID.Scan(id); err != nil {
		return pgtype.UUID{}, ErrNotFound
	}
	return gameID, nil
}
