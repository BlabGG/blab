# Blab

Private voice and text communities that you can host, brand, and use everywhere.

<p align="center">
  <a href="https://blab.gg">Website</a>
  ·
  <a href="https://app.blab.gg">Web app</a>
  ·
  <a href="#local-development">Run locally</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://blab.gg/screenshots/dark/messaging.png">
    <source media="(prefers-color-scheme: light)" srcset="https://blab.gg/screenshots/light/messaging.png">
    <img src="https://blab.gg/screenshots/dark/messaging.png" alt="Blab messaging workspace" width="900">
  </picture>
</p>

Blab is a modern community chat platform for small teams, friend groups, clubs,
and creator communities that want the familiar shape of rooms, direct messages,
voice hangouts, roles, and server branding without giving up control of their
space.

This repository contains the Blab product stack: a Go realtime API server, a
React web app and PWA, an Electron desktop app, a native SwiftUI iOS client, and
the Playwright coverage used to keep the experience sharp across screen sizes
and themes.

## Feature Overview

### Real-time messaging

Blab supports text rooms, direct messages, group DMs, mentions, read positions,
unread counts, reactions, link previews, message deletion, and file attachments.
Room-level WebSocket streams keep timelines fresh without forcing a full app
reload.

### Voice rooms

Voice channels are powered by LiveKit and include live participant presence,
mute/deafen state, camera status, screen sharing, and per-user volume
preferences. Web, desktop, and iOS clients all speak to the same voice and
presence APIs.

### Community structure

Servers can organize rooms into categories, reorder channels, manage direct
message spaces, and display community context through member lists,
avatars, roles, and custom profile nameplates.

### Roles and moderation

Blab includes role creation, role ordering, member assignment, role colors,
role icons, and scoped permissions for channel management, server settings,
roles, messages, and emoji administration.

### Server identity and customization

Each server can set its own name, icon, banner, system channel, custom emoji,
and visual personality. The app is built to make a community feel like its own
place rather than a generic room list.

### Notifications and app polish

The web and desktop clients include desktop notifications, app badges, PWA
support, reconnecting WebSockets, responsive mobile drawers, theme-aware UI, and
Sentry instrumentation. The server supports web push and APNS registration for
native mobile notifications.

### Deployable backend

The Go backend uses chi, WebSockets, migrations, lifecycle health endpoints,
rate limiting, optional Sentry observability, local or S3-compatible storage,
SQLite or MySQL, Redis-backed pub/sub for multi-instance deployments, and
Docker/Caddy production wiring.

## Screenshots

| Messaging | Voice rooms | Server branding |
| --- | --- | --- |
| <img src="https://blab.gg/screenshots/dark/messaging.png" alt="Blab text room with messages, DMs, roles, reactions, and attachments" width="320"> | <img src="https://blab.gg/screenshots/dark/voice-channel.png" alt="Blab voice channel with participant controls" width="320"> | <img src="https://blab.gg/screenshots/dark/server-branding.png" alt="Blab server branding settings" width="320"> |

| Roles | Mobile chat | Login |
| --- | --- | --- |
| <img src="https://blab.gg/screenshots/dark/roles.png" alt="Blab role management" width="320"> | <img src="https://blab.gg/screenshots/dark/mobile-chat.png" alt="Blab mobile chat layout" width="320"> | <img src="https://blab.gg/screenshots/dark/login.png" alt="Blab login and server connection screen" width="320"> |

## What's In This Repo

| Path | Purpose |
| --- | --- |
| `server/` | Go API, realtime hubs, storage, migrations, auth, voice tokens, push notifications, and backend tests. |
| `web/` | React Router web app, PWA assets, client stores, realtime services, UI components, and frontend tests. |
| `desktop/` | Electron shell around the web app with tray, updater, deep links, screen sharing, and desktop integration. |
| `iOS/` | Native SwiftUI client, local Swift packages, app configuration, and iOS test targets. |
| `e2e/` | Playwright tests, seeded test helpers, visual snapshots, and screenshot generation for the landing assets. |
| `docker-compose*.yml` | Local dependency stack and production deployment wiring. |

## Tech Stack

- **Backend:** Go, chi, WebSockets, SQLite/MySQL, Redis, LiveKit, S3-compatible storage
- **Web:** React 19, React Router 7, Vite, Zustand, Vitest, Playwright
- **Desktop:** Electron, electron-vite, electron-builder
- **iOS:** SwiftUI, Observation, async/await, local Swift packages
- **Ops:** Docker Compose, Caddy, migrations, health/readiness endpoints, optional Sentry

## Local Development

Install dependencies:

```sh
make install
cp server/.env.example server/.env
```

Start the pieces you need:

```sh
make dev-livekit   # voice backend for local calls
make dev-server    # API on :8081
make dev-web       # web app on :5173
make dev-desktop   # Electron app
```

Useful build and test commands:

```sh
make build-server
make build-web
make build-desktop
make build-ios
make e2e
make test-ios
```

For a containerized local backend stack with MySQL, Redis, and LiveKit:

```sh
docker compose up --build
```

## Production Setup

Blab can be deployed from this repository without using a hosted Blab container
registry. The production compose file builds the Go server and web app locally,
then runs them behind Caddy with a bundled LiveKit service.

### 1. Prepare the host

Use a Linux host with Docker Compose, a domain pointed at the host, and these
ports open:

- `80/tcp` and `443/tcp` for Caddy and automatic TLS.
- `443/udp` for HTTP/3.
- `7882/udp` for LiveKit media traffic.

Clone the repo on the server, then create the production environment file:

```sh
cp production.env.example .env
```

Edit `.env` and set at least:

- `DOMAIN`, for example `chat.example.com`.
- `PUBLIC_URL`, normally `https://chat.example.com`.
- `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`, using long random values.

On a fresh Debian or Ubuntu host, the bundled installer can do the same setup
from a cloned checkout:

```sh
sudo ./bin/install chat.example.com
```

It installs Docker if needed, writes `/opt/blab/.env`, copies the current source
checkout to `/opt/blab`, and builds the production image locally.

### 2. Choose a database

**SQLite** is the default. It is the easiest production setup for a single
server: Blab stores the database at `/data/blab.db` inside the `blab-data`
Docker volume, runs migrations on startup, and uses WAL mode. Back up the
`blab-data` volume along with uploads.

Use SQLite when you want a simple one-machine deployment and do not need
horizontal scaling.

**MySQL** is the better choice when you want a managed database, larger install,
or more than one Blab server instance. Set:

```env
DATABASE_TYPE=mysql
MYSQL_HOST=mysql
MYSQL_DATABASE=blab
MYSQL_USER=blab
MYSQL_PASSWORD=...
MYSQL_ROOT_PASSWORD=...
```

To run the bundled MySQL container, start compose with the `mysql` profile:

```sh
docker compose -f docker-compose.prod.yml --profile mysql up -d --build
```

For managed MySQL, leave the profile off and point `MYSQL_HOST`, `MYSQL_USER`,
`MYSQL_PASSWORD`, and `MYSQL_DATABASE` at your provider.

### 3. Choose file storage

**Local storage** is the default. Avatars, custom emoji, server banners, server
icons, and message attachments are stored in Docker volumes mounted under
`/app/uploads`. This is simple and works well for a single host, but backups
must include the upload volumes.

Use local storage with:

```env
STORAGE_TYPE=local
```

**S3-compatible storage** is better for durable uploads, CDN-backed delivery,
managed backups, or multi-instance deployments. Blab supports AWS S3 and
compatible services such as R2, MinIO, or Spaces:

```env
STORAGE_TYPE=s3
S3_BUCKET=...
S3_REGION=...
S3_ACCESS_KEY=...
S3_SECRET_KEY=...
S3_ENDPOINT=        # optional for non-AWS S3-compatible providers
S3_CDN_URL=         # optional public CDN/base URL
S3_KEY_PREFIX=      # optional object key prefix
```

Objects must be publicly readable through either the bucket URL or `S3_CDN_URL`,
because clients render those URLs directly.

### 4. Decide on single-instance or multi-instance

For one `blab-server` container, keep the default in-memory pub/sub:

```env
PUBSUB_TYPE=memory
```

For multiple server containers, use Redis so WebSocket events, global presence,
link-preview cache, and sessions are shared:

```env
PUBSUB_TYPE=redis
REDIS_URL=redis://redis:6379
```

To run the bundled Redis container, add the `redis` profile:

```sh
docker compose -f docker-compose.prod.yml --profile redis up -d --build
```

### 5. Start Blab

For the default SQLite, local-storage, single-instance deployment:

```sh
docker compose -f docker-compose.prod.yml up -d --build
```

The first build compiles the Go server, builds the React app, copies the web
assets into the shared Caddy volume, starts LiveKit, and lets Caddy request TLS
certificates for `DOMAIN`.

Verify the deployment:

```sh
curl https://$DOMAIN/api/health
docker compose -f docker-compose.prod.yml logs -f blab-server
```

### 6. Production options

Web push requires `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Leave them blank
to disable browser push subscriptions.

Native iOS push requires APNS credentials in `APNS_KEY_ID`, `APNS_TEAM_ID`,
`APNS_BUNDLE_ID`, and `APNS_PRIVATE_KEY`.

Sentry is optional. Set `SENTRY_SERVER_DSN` for backend telemetry and
`VITE_SENTRY_DSN` before building if you want web-client telemetry baked into
the frontend bundle.

The bundled LiveKit service is the default. If you run LiveKit separately, set
`LIVEKIT_HOST` to the server-side URL and `LIVEKIT_WS_URL` to the public
WebSocket URL clients should join.

For updates, pull the latest source and rebuild:

```sh
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

Backups should include the database, upload storage, and Caddy data. With the
default compose stack, that means `blab-data`, all `blab-*` upload volumes, and
`caddy-data`. If using MySQL or S3, use your provider's snapshot/backup tooling
for those services.

## License

Blab is licensed under the Apache License 2.0. The Blab name, logos, icons,
domains, and product identity are reserved trademarks; see
[`TRADEMARKS.md`](TRADEMARKS.md).
