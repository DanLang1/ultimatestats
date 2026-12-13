package logging

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"testing"
)

func TestLogLinesUseCloudLoggingFieldNames(t *testing.T) {
	for _, tc := range []struct {
		level        slog.Level
		wantSeverity string
	}{
		{slog.LevelDebug, "DEBUG"},
		{slog.LevelInfo, "INFO"},
		{slog.LevelWarn, "WARNING"},
		{slog.LevelError, "ERROR"},
	} {
		t.Run(tc.wantSeverity, func(t *testing.T) {
			var output bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&output, &slog.HandlerOptions{
				Level:       slog.LevelDebug,
				ReplaceAttr: toCloudLoggingFields,
			}))

			logger.Log(t.Context(), tc.level, "request failed", "error", "connection reset")

			var line map[string]any
			if err := json.Unmarshal(output.Bytes(), &line); err != nil {
				t.Fatal(err)
			}
			if line["severity"] != tc.wantSeverity || line["message"] != "request failed" {
				t.Fatalf("line = %v, want severity %s and message", line, tc.wantSeverity)
			}
			if _, hasLevel := line["level"]; hasLevel {
				t.Fatal("line still has slog's level field")
			}
			if line["error"] != "connection reset" || line["time"] == nil {
				t.Fatalf("line = %v, want other fields kept", line)
			}
		})
	}
}

func TestGroupedAttributesKeepTheirNames(t *testing.T) {
	var output bytes.Buffer
	slog.New(slog.NewJSONHandler(&output, &slog.HandlerOptions{ReplaceAttr: toCloudLoggingFields})).
		Info("share created", slog.Group("request", slog.String("level", "nested")))

	var line map[string]any
	if err := json.Unmarshal(output.Bytes(), &line); err != nil {
		t.Fatal(err)
	}
	request, _ := line["request"].(map[string]any)
	if request["level"] != "nested" {
		t.Fatalf("grouped attribute was renamed: %v", line)
	}
}
