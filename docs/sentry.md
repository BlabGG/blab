# Sentry setup

Blab reports Sentry data from the web app, Electron desktop app, iOS app, and the Go server.
The web integration is shared by the standalone deployment and by the `app-web` image built from `~/Development/blab-hosting`.

## Projects

Use the Sentry org slug for Blab GG in `SENTRY_ORG`. Recommended project slugs:

- `blab-web` for the React Router web app
- `blab-desktop` for Electron main, preload, and renderer bundles
- `apple-ios` for the native iOS app
- `blab-server` for the standalone Go API/server

The server project has been created in `blab-gg`:

- `blab-server` (`4511345497669632`)

Verify project access with:

```sh
sentry-cli login
sentry-cli info
sentry-cli projects list -o blab-gg
```

The npm-provided `sentry-cli 2.58.5` can list projects but does not expose `projects create`.
If the project ever needs to be recreated from a shell, use the authenticated Sentry API with a token that has project write/admin access.
The token used by builds only needs release and artifact upload access.

## Runtime env

Set these public Vite variables anywhere the web bundle is built:

```sh
VITE_SENTRY_DSN=https://...
VITE_SENTRY_ENVIRONMENT=production
VITE_SENTRY_RELEASE=$(git rev-parse HEAD)
VITE_SENTRY_TRACES_SAMPLE_RATE=0.2
VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE=0.02
VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE=1
VITE_SENTRY_PROFILES_SAMPLE_RATE=0.02
VITE_SENTRY_SEND_DEFAULT_PII=false
VITE_SENTRY_TRACE_TARGETS=https://app.example.com,https://api.example.com
```

Optional toggles:

```sh
VITE_SENTRY_LOGS_ENABLED=true
VITE_SENTRY_REPLAY_MASK_TEXT=true
VITE_SENTRY_REPLAY_BLOCK_MEDIA=true
```

Desktop main process also reads:

```sh
SENTRY_DSN=https://...
SENTRY_ENVIRONMENT=production
SENTRY_RELEASE=$(git rev-parse HEAD)
SENTRY_TRACES_SAMPLE_RATE=0.2
SENTRY_SEND_DEFAULT_PII=false
SENTRY_RENDERER_PROFILING=true
SENTRY_ATTACH_SCREENSHOT=false
SENTRY_LOGS_ENABLED=true
```

iOS runtime reads a build setting surfaced through `Info.plist`:

```sh
BLAB_SENTRY_DSN=https://...
```

The checked-in iOS Debug and Release configs leave `BLAB_SENTRY_DSN` empty, so iOS Sentry telemetry is disabled by default for local, fork, and community builds. Pass `BLAB_SENTRY_DSN` to Xcode or `iOS/scripts/upload-testflight.sh` only for builds that should report to that project.

Server runtime reads:

```sh
SENTRY_SERVER_DSN=https://...
SENTRY_ENVIRONMENT=production
SENTRY_RELEASE=$(git rev-parse HEAD)
SENTRY_TRACES_SAMPLE_RATE=0.2
SENTRY_TRACING_ENABLED=true
SENTRY_LOGS_ENABLED=true
SENTRY_METRICS_ENABLED=true
SENTRY_SEND_DEFAULT_PII=false
SENTRY_TRACE_TARGETS=https://app.example.com,https://api.example.com
```

## Source maps and releases

Set these private build variables for source map upload and release/deploy tracking:

```sh
SENTRY_AUTH_TOKEN=...
SENTRY_ORG=<org-slug>
SENTRY_WEB_PROJECT=blab-web
SENTRY_DESKTOP_PROJECT=blab-desktop
SENTRY_RELEASE=$(git rev-parse HEAD)
SENTRY_ENVIRONMENT=production
```

The React Router and Electron Vite builds upload source maps when the auth token, org, and project slug are present. Uploaded browser maps are deleted from build output after upload. Electron uploads use release dists for `desktop-main`, `desktop-preload`, and `desktop-renderer`.

## Standalone Docker

For a standalone Blab deployment, pass Sentry values into the main `Dockerfile` build stage:

```sh
docker build \
  --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
  --build-arg SENTRY_ORG="$SENTRY_ORG" \
  --build-arg SENTRY_WEB_PROJECT=blab-web \
  --build-arg SENTRY_RELEASE="$(git rev-parse HEAD)" \
  --build-arg SENTRY_ENVIRONMENT=production \
  --build-arg VITE_SENTRY_DSN="$VITE_SENTRY_DSN" \
  --build-arg VITE_SENTRY_ENVIRONMENT=production \
  --build-arg VITE_SENTRY_RELEASE="$(git rev-parse HEAD)" \
  -t blab .
```

The Sentry auth token is only needed while building. Avoid passing it to the runtime container.

For server-side reporting, pass `SENTRY_SERVER_DSN` and runtime Sentry settings to the container environment. The DSN belongs to the `blab-server` project.

## Desktop release builds

Build desktop with both runtime DSNs and release upload settings:

```sh
SENTRY_AUTH_TOKEN="$SENTRY_AUTH_TOKEN" \
SENTRY_ORG="$SENTRY_ORG" \
SENTRY_DESKTOP_PROJECT=blab-desktop \
SENTRY_DSN="$SENTRY_DSN" \
VITE_SENTRY_DSN="$SENTRY_DSN" \
SENTRY_RELEASE="$(git rev-parse HEAD)" \
SENTRY_ENVIRONMENT=production \
npm run -w desktop package
```

## iOS release builds

Build iOS with runtime reporting enabled only when the build should send telemetry to your Sentry project:

```sh
BLAB_SENTRY_DSN="$BLAB_SENTRY_DSN" \
SENTRY_AUTH_TOKEN="$SENTRY_AUTH_TOKEN" \
./iOS/scripts/upload-testflight.sh
```

## What is instrumented

The browser SDK captures route errors, React Router navigation/fetch spans, API request spans, WebSocket breadcrumbs, LiveKit errors, console warnings/errors as logs, session replay, browser profiling, release data, user context, and active server context.

The Electron SDK captures main-process errors, renderer errors through the React Router SDK, renderer-to-main IPC envelopes, startup tracing, renderer profiling, native crash/minidump support from the Electron SDK defaults, release source maps, and console logs.

The Go server SDK captures HTTP request transactions with chi route names, panic issues, error-level `slog` issues, structured Sentry logs, authenticated user IDs, request IDs, HTTP request count/duration metrics, SQL spans, cache spans, storage spans, LiveKit spans, and outbound HTTP spans for link previews, Web Push, APNs, and other instrumented clients.

Browser-to-server trace propagation uses `sentry-trace` and `baggage` headers. Cross-origin API front doors must allow `Baggage`, `Sentry-Trace`, and, when W3C propagation is enabled, `Traceparent` in CORS preflight responses.

`Caddyfile` sends `Document-Policy: js-profiling` so browser profiling can collect JavaScript samples.
