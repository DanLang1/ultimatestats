// Package logging builds the server's JSON logger in the shape Cloud Logging reads from Cloud Run's
// stdout: `severity` and `message` are special fields that set the entry's severity and its summary
// line, and slog's RFC 3339 `time` sets the entry's timestamp.
// https://docs.cloud.google.com/logging/docs/agent/logging/configuration#special-fields
package logging

import (
	"io"
	"log/slog"
)

// New returns a JSON logger whose output Cloud Logging files under the right severity.
func New(w io.Writer) *slog.Logger {
	return slog.New(slog.NewJSONHandler(w, &slog.HandlerOptions{ReplaceAttr: toCloudLoggingFields}))
}

func toCloudLoggingFields(groups []string, attr slog.Attr) slog.Attr {
	if len(groups) > 0 {
		return attr
	}
	switch attr.Key {
	case slog.LevelKey:
		return slog.String("severity", cloudSeverity(attr.Value.Any().(slog.Level)))
	case slog.MessageKey:
		return slog.Attr{Key: "message", Value: attr.Value}
	}
	return attr
}

// cloudSeverity maps slog's levels onto Cloud Logging's LogSeverity names. slog calls warnings
// WARN, while Cloud Logging's name is WARNING.
func cloudSeverity(level slog.Level) string {
	switch {
	case level >= slog.LevelError:
		return "ERROR"
	case level >= slog.LevelWarn:
		return "WARNING"
	case level >= slog.LevelInfo:
		return "INFO"
	default:
		return "DEBUG"
	}
}
