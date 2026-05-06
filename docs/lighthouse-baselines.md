# Lighthouse baselines

Run all baseline reports locally:

```sh
npm run -w e2e lighthouse:baseline
```

The command builds the production web bundle, starts the Go API on `127.0.0.1:8092`, starts `vite preview` with API proxying on `127.0.0.1:5182`, seeds a controlled admin user and baseline chat room, then writes JSON/HTML reports to `e2e/lighthouse-results/latest/`.

## Covered flows

| Flow | Route | Form factor | Purpose |
| --- | --- | --- | --- |
| Authenticated mobile app | Baseline chat room | Mobile | Replaces the original authenticated mobile report. |
| Authenticated desktop app | Baseline chat room | Desktop | Tracks the high-performing post-backfill desktop baseline. |
| Unauthenticated add-server mobile | `/add-server` | Mobile | Replaces the original unauthenticated mobile report. |

## Warning budgets

Budgets are warning-only by default so CI can collect stable history before the thresholds become PR gates. Set `LIGHTHOUSE_BUDGET_MODE=strict` to make budget misses fail the command.

| Metric | Mobile target | Desktop target |
| --- | ---: | ---: |
| Performance score | >= 95 | >= 98 |
| Largest Contentful Paint | < 2500 ms | < 1200 ms |
| Total Blocking Time | < 100 ms | < 100 ms |
| Total transfer size | < 1800 KiB | < 1800 KiB |
| Script transfer size | < 1200 KiB | < 1200 KiB |
| Image transfer size | < 300 KiB | < 300 KiB |
| Uploaded/image waste | < 100 KiB | < 100 KiB |
| Forced reflow audit | green | green |

The summary also records accessibility, best-practices, SEO, CLS, Speed Index, cache TTL score, forced reflow score, JavaScript bytes, image bytes, and image waste when Lighthouse exposes those audits.

## CI

The `Lighthouse Baseline` workflow runs on pull requests touching web, server, hosting, or Lighthouse files. It uploads the full report directory as an artifact and appends the score table to the GitHub Actions step summary.

Promote budgets to PR gates after the warning history is stable by setting `LIGHTHOUSE_BUDGET_MODE=strict` in the workflow or repository environment.
