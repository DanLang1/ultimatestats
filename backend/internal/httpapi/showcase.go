package httpapi

import (
	"net/http"
	"time"
)

// showcaseGameResponse matches the app's `ShowcaseGameMeta`, which reads PostgREST's column names.
type showcaseGameResponse struct {
	ID          string    `json:"id"`
	GameID      string    `json:"game_id"`
	GameType    string    `json:"game_type"`
	Title       string    `json:"title"`
	Description *string   `json:"description"`
	Tags        []string  `json:"tags"`
	CreatedAt   time.Time `json:"created_at"`
	ImportCount int32     `json:"import_count"`
}

func (s *Server) handleListShowcase(w http.ResponseWriter, r *http.Request) {
	games, err := s.showcase.List(r.Context())
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	response := make([]showcaseGameResponse, len(games))
	for i, game := range games {
		response[i] = showcaseGameResponse(game)
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleShowcasePayload(w http.ResponseWriter, r *http.Request) {
	payload, err := s.showcase.Payload(r.Context(), r.PathValue("id"))
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	writeStoredJSON(w, payload)
}

func (s *Server) handleRecordShowcaseImport(w http.ResponseWriter, r *http.Request) {
	if err := s.showcase.RecordImport(r.Context(), r.PathValue("id")); err != nil {
		s.writeServiceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
