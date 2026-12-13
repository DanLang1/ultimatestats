# U-Stat API

Simple Go api which sits between Supabase and the u-stat app. The app used to call Supabase directly, but now I added a dedicated api to handle this. Should make future updates a little easier and less tied to Supabase. Now Supabase is just the DB provider, and if I want it'd be pretty simple to move off of it in the future.

## Running locally

Requires Go, [sqlc](https://sqlc.dev), [goose](https://pressly.github.io/goose/), and Postgres 17.
Add a user and password to the URLs if your Postgres server needs them.

```bash
createdb ustat_api && goose -dir db/migrations postgres "postgres://localhost:5432/ustat_api" up
```

```bash
DATABASE_URL="postgres://localhost:5432/ustat_api" PORT=8787 go run ./cmd/api
```

| Variable         | Default                | Notes                         |
| ---------------- | ---------------------- | ----------------------------- |
| `DATABASE_URL`   | required               | Any Postgres connection URL   |
| `PORT`           | `8080`                 | Cloud Run sets this           |
| `SHARE_BASE_URL` | `https://u-stat.app/s` | Prefix of returned share URLs |

## Schema changes

Add a migration with `goose -dir db/migrations create <name> sql`, then run `sqlc generate`. New
tables must enable row level security, since Supabase exposes `public` tables to its `anon` role.
Apply migrations to production by hand with the `postgres` session pooler URL (port 5432), before
deploying code that depends on them.

## Deploying

Pushes to `main` that touch `backend/` queue a Cloud Build that builds this folder's Dockerfile and
deploys it to Cloud Run once approved in Cloud Build's History.
