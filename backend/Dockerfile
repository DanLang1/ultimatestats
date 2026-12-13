# Two stages: compile a static Go binary, then copy only that binary into a minimal image.
# Built by Cloud Build (or `docker build .`) from this folder; Cloud Run sets PORT at runtime.

FROM golang:1.27 AS build
WORKDIR /src

# Download modules in their own layer so code-only changes reuse the cache.
COPY go.mod go.sum ./
RUN go mod download

COPY . .
# CGO off gives a fully static binary that runs on distroless/static (no libc).
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# distroless/static: CA certificates and timezone data only, no shell or package manager.
# The :nonroot tag runs as an unprivileged user (uid 65532).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /api
EXPOSE 8080
ENTRYPOINT ["/api"]
