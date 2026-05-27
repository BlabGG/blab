# syntax=docker/dockerfile:1.7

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
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG SENTRY_WEB_PROJECT
ARG SENTRY_RELEASE
ARG SENTRY_ENVIRONMENT
ARG VITE_SENTRY_DSN
ARG VITE_SENTRY_ENVIRONMENT
ARG VITE_SENTRY_RELEASE
ARG VITE_SENTRY_TRACES_SAMPLE_RATE
ARG VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE
ARG VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE
ARG VITE_SENTRY_PROFILES_SAMPLE_RATE
ARG VITE_SENTRY_SEND_DEFAULT_PII
ARG VITE_SENTRY_TRACE_TARGETS
ARG VITE_SENTRY_REPLAY_MASK_TEXT
ARG VITE_SENTRY_REPLAY_BLOCK_MEDIA
ARG VITE_SENTRY_LOGS_ENABLED
ENV SENTRY_ORG=${SENTRY_ORG}
ENV SENTRY_PROJECT=${SENTRY_PROJECT}
ENV SENTRY_WEB_PROJECT=${SENTRY_WEB_PROJECT}
ENV SENTRY_RELEASE=${SENTRY_RELEASE}
ENV SENTRY_ENVIRONMENT=${SENTRY_ENVIRONMENT}
ENV VITE_SENTRY_DSN=${VITE_SENTRY_DSN}
ENV VITE_SENTRY_ENVIRONMENT=${VITE_SENTRY_ENVIRONMENT}
ENV VITE_SENTRY_RELEASE=${VITE_SENTRY_RELEASE}
ENV VITE_SENTRY_TRACES_SAMPLE_RATE=${VITE_SENTRY_TRACES_SAMPLE_RATE}
ENV VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE=${VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE}
ENV VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE=${VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE}
ENV VITE_SENTRY_PROFILES_SAMPLE_RATE=${VITE_SENTRY_PROFILES_SAMPLE_RATE}
ENV VITE_SENTRY_SEND_DEFAULT_PII=${VITE_SENTRY_SEND_DEFAULT_PII}
ENV VITE_SENTRY_TRACE_TARGETS=${VITE_SENTRY_TRACE_TARGETS}
ENV VITE_SENTRY_REPLAY_MASK_TEXT=${VITE_SENTRY_REPLAY_MASK_TEXT}
ENV VITE_SENTRY_REPLAY_BLOCK_MEDIA=${VITE_SENTRY_REPLAY_BLOCK_MEDIA}
ENV VITE_SENTRY_LOGS_ENABLED=${VITE_SENTRY_LOGS_ENABLED}
COPY package.json package-lock.json ./
COPY web/package.json web/package.json
COPY desktop/package.json desktop/package.json
RUN npm ci
COPY web/ web/
RUN --mount=type=secret,id=sentry_auth_token,required=false \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
    npm run -w web build

# Stage 3: Runtime
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates wget \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -r -s /usr/sbin/nologin blab

WORKDIR /app
COPY --from=go-build /blab-server ./blab-server
COPY --from=web-build /src/web/build/client ./web/dist
COPY docker-entrypoint.sh ./

RUN mkdir -p /data /srv/web uploads/avatars uploads/emojis uploads/server-banners uploads/server-icons uploads/message-attachments \
    && chown -R blab:blab /app /data /srv/web

USER blab

ENV DATABASE_PATH=/data/blab.db

EXPOSE 8081

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
    CMD wget -qO- http://localhost:8081/api/health || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
