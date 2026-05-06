# Sentry setup

Blab reports Sentry data from the web app and the Electron desktop app. The web integration is shared by the standalone deployment and by the `app-web` image built from `~/Development/blab-hosting`.

## Projects

Use the Sentry org slug for Blab GG in `SENTRY_ORG`. Recommended project slugs:

- `blab-web` for the React Router web app
- `blab-desktop` for Electron main, preload, and renderer bundles

Project creation could not be completed from this checkout because `sentry-cli 3.4.1` has no `projects create` subcommand and no Sentry auth token was configured locally. Finish project creation from an authenticated machine or the Sentry UI/API, then verify access with:

```sh
sentry-cli login
sentry-cli info
sentry-cli projects list -o <org-slug>
```

The token used for project creation needs project write access. The token used by builds only needs release and artifact upload access.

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
VITE_SENTRY_FEEDBACK_ENABLED=true
VITE_SENTRY_FEEDBACK_SCREENSHOT=true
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
  --build-arg SENTRY_AUTH_TOKEN="$SENTRY_AUTH_TOKEN" \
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

## What is instrumented

The browser SDK captures route errors, React Router navigation/fetch spans, API request spans, WebSocket breadcrumbs, LiveKit errors, console warnings/errors as logs, session replay, feedback, browser profiling, release data, user context, and active server context.

The Electron SDK captures main-process errors, renderer errors through the React Router SDK, renderer-to-main IPC envelopes, startup tracing, renderer profiling, native crash/minidump support from the Electron SDK defaults, release source maps, and console logs.

`Caddyfile` sends `Document-Policy: js-profiling` so browser profiling can collect JavaScript samples.
