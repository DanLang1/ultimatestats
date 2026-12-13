package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/DanLang1/ustat-api/internal/config"
	"github.com/DanLang1/ustat-api/internal/db"
	"github.com/DanLang1/ustat-api/internal/httpapi"
	"github.com/DanLang1/ustat-api/internal/logging"
	"github.com/DanLang1/ustat-api/internal/shares"
	"github.com/DanLang1/ustat-api/internal/showcase"
)

const (
	// An unreachable database should fail startup quickly instead of hanging until Cloud Run gives up.
	startupPingTimeout = 5 * time.Second
	shutdownTimeout    = 10 * time.Second

	// Sized for a 4 MiB upload or a large share download on a slow mobile connection.
	readTimeout  = 30 * time.Second
	writeTimeout = 30 * time.Second
	idleTimeout  = 60 * time.Second
)

func main() {
	log := logging.New(os.Stdout)
	if err := run(log); err != nil {
		log.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	pingCtx, cancelPing := context.WithTimeout(ctx, startupPingTimeout)
	defer cancelPing()
	if err := pool.Ping(pingCtx); err != nil {
		return fmt.Errorf("ping db: %w", err)
	}

	queries := db.New(pool)
	shareService := shares.NewService(queries)
	showcaseService := showcase.NewService(queries)
	server := httpapi.NewServer(shareService, showcaseService, pool, cfg.ShareBaseURL, log)
	httpServer := &http.Server{
		Handler:           server.Routes(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}

	// Bind before logging, so "listening" is only logged once the port is actually open.
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", ":"+cfg.Port)
	if err != nil {
		return fmt.Errorf("listen on port %s: %w", cfg.Port, err)
	}
	log.Info("listening", "addr", listener.Addr().String())

	serveErr := make(chan error, 1)
	go func() {
		serveErr <- httpServer.Serve(listener)
	}()

	select {
	case err := <-serveErr:
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := httpServer.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
