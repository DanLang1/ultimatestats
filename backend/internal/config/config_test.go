package config

import "testing"

func TestLoadRequiresDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("Load succeeded without DATABASE_URL")
	}
}

func TestLoadDefaults(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("PORT", "")
	t.Setenv("SHARE_BASE_URL", "")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != defaultPort || cfg.ShareBaseURL != defaultShareBaseURL {
		t.Fatalf("cfg = %+v, want default port and share base URL", cfg)
	}
}

func TestLoadTrimsShareBaseURLTrailingSlash(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("SHARE_BASE_URL", "https://staging.u-stat.app/s/")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ShareBaseURL != "https://staging.u-stat.app/s" {
		t.Fatalf("ShareBaseURL = %q", cfg.ShareBaseURL)
	}
}
