# Edge and CDN cache strategy

This is the production cache contract for `app.blab.gg`.

## Path policy

| Path | Owner | Cache policy | Notes |
| --- | --- | --- | --- |
| `/assets/*` | Caddy static file server | `public, max-age=31536000, immutable` | React Router/Vite emits content-hashed files. Deploys do not purge these; new builds reference new names. |
| `/api/files/*` fingerprinted media | Go file handler through Caddy/Cloudflare | `public, max-age=31536000, immutable` | Generated avatar, emoji, server icon, and banner variants include a fingerprint-like segment before the size/format file. |
| `/api/files/*` legacy media | Go file handler through Caddy/Cloudflare | `public, max-age=3600` | Kept short-lived because the URL may not prove immutability. |
| `/`, `/add-server`, `/servers/*`, fallback HTML | Caddy static file server | `no-cache` | HTML must revalidate on every navigation so deploys pick up the latest asset graph. |
| `/sw.js` | Caddy static file server | `no-cache, no-store, must-revalidate` | Service worker updates must not be pinned at the edge. |
| `/manifest.webmanifest` | Caddy static file server | `no-cache` | Revalidate so icon/theme changes deploy safely. |
| `/robots.txt` | Caddy static file server | `public, max-age=14400` | Intentionally crawlable long enough to avoid repeated parser fetches, short enough to adjust policy. |
| `/nameplates/*` and app icons | Caddy static file server | `public, max-age=31536000` | Stable release assets. Update by changing filenames or purging the exact path. |

## Deploy behavior

The container image carries the built web client at `/app/web/dist`. On boot, `docker-entrypoint.sh` copies that build into the shared `/srv/web` volume so Caddy sees the current build even when the named volume already exists.

Safe deploys rely on this split:

- HTML, manifest, and service worker paths revalidate every time.
- Hashed `/assets/*` URLs are immutable and can stay cached for a year.
- Uploaded media variants use new fingerprinted paths when content changes.

Routine deploys should not require a broad Cloudflare purge. If a deploy serves stale shell files, purge only `/`, `/index.html`, `/add-server`, `/sw.js`, and `/manifest.webmanifest`. If a non-hashed icon or nameplate is replaced in place, purge that exact file path.

## Tenant media

Tenant media stays on the app origin under `/api/files/*`; clients do not receive S3 bucket URLs or provider-specific signed URLs. The local file handler cleans paths, rejects traversal, sets validators, and assigns cache headers from `server/internal/storage/cache_control.go`.

Media intended to be immutable must keep a stable generated URL with a fingerprint segment. Updating an avatar, custom emoji, server icon, or banner should write new variants and update the stored URL instead of mutating bytes behind an existing immutable URL.

## Monitoring

Run the monitor locally:

```sh
npm run cache:monitor
```

The `Cache Monitor` GitHub Actions workflow runs every six hours and on cache-related pushes. It checks:

- HTML and app-shell routes stay `no-cache`.
- `/sw.js`, `/manifest.webmanifest`, and `/robots.txt` keep their intended cache and content-type headers.
- A sample of emitted `/assets/*` files is immutable.
- Cloudflare `cf-cache-status` is a hit-like value after a warm request when Cloudflare headers are present.
- Optional tenant media URLs from `CACHE_MONITOR_MEDIA_URLS` are immutable and report transfer size.

Set repository variable `CACHE_MONITOR_MEDIA_URLS` to a comma-separated list of production `/api/files/*` media variants from the baseline test server. The workflow uploads `cache-monitor.json` and writes a run summary with cache hit ratio, asset bytes, media bytes, warnings, and failures.
