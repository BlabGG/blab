# Stage 1: Build Go binary
FROM golang:1.26-bookworm AS go-build
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ .
RUN CGO_ENABLED=1 go build -o /blab-server ./cmd/server

# Stage 2: Build frontend
FROM node:22-slim AS web-build
WORKDIR /src
COPY package.json package-lock.json ./
COPY web/package.json web/package.json
COPY desktop/package.json desktop/package.json
RUN npm ci
COPY web/ web/
RUN npm run -w web build

# Stage 3: Runtime
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates wget \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -r -s /usr/sbin/nologin blab

WORKDIR /app
COPY --from=go-build /blab-server ./blab-server
COPY --from=web-build /src/web/build/client ./web/dist
COPY docker-entrypoint.sh ./

RUN mkdir -p /data /srv/web uploads/avatars uploads/emojis uploads/server-banners uploads/server-icons \
    && chown -R blab:blab /app /data /srv/web

USER blab

ENV DATABASE_PATH=/data/blab.db

EXPOSE 8081

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
    CMD wget -qO- http://localhost:8081/api/health || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
