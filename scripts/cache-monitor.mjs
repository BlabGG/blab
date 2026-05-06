#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const baseUrl = normalizeBaseUrl(process.env.CACHE_MONITOR_BASE_URL ?? "https://app.blab.gg");
const maxAssets = Number.parseInt(process.env.CACHE_MONITOR_MAX_ASSETS ?? "8", 10);
const mediaUrls = parseList(process.env.CACHE_MONITOR_MEDIA_URLS ?? "");
const outputJson = process.env.CACHE_MONITOR_OUTPUT_JSON;
const outputMarkdown = process.env.CACHE_MONITOR_OUTPUT_MARKDOWN || process.env.GITHUB_STEP_SUMMARY;

const startedAt = new Date();
const checks = [];
const failures = [];
const warnings = [];

try {
  await run();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  failures.push(message);
}

const summary = buildSummary();
const markdown = renderMarkdown(summary);

if (outputJson) {
  await writeArtifact(outputJson, JSON.stringify(summary, null, 2) + "\n");
}

if (outputMarkdown) {
  await writeArtifact(outputMarkdown, markdown);
}

if (!outputMarkdown) {
  process.stdout.write(markdown);
}

if (failures.length > 0) {
  process.exitCode = 1;
}

async function run() {
  const root = await checkUrl({
    label: "HTML app shell",
    url: new URL("/", baseUrl).href,
    group: "html",
    expectedCache: ["no-cache"],
  });

  const html = await root.response.text();
  const assetUrls = extractAssetUrls(html).slice(0, Number.isFinite(maxAssets) ? maxAssets : 8);
  if (assetUrls.length === 0) {
    failures.push("No /assets/* references were found in the app shell HTML.");
  }

  await checkUrl({
    label: "Add server route",
    url: new URL("/add-server", baseUrl).href,
    group: "html",
    expectedCache: ["no-cache"],
  });

  await checkUrl({
    label: "Service worker",
    url: new URL("/sw.js", baseUrl).href,
    group: "service-worker",
    expectedCache: ["no-cache", "no-store"],
  });

  await checkUrl({
    label: "Manifest",
    url: new URL("/manifest.webmanifest", baseUrl).href,
    group: "manifest",
    expectedCache: ["no-cache"],
  });

  await checkUrl({
    label: "Robots",
    url: new URL("/robots.txt", baseUrl).href,
    group: "robots",
    expectedCache: ["max-age=14400"],
    expectedContentType: "text/plain",
  });

  for (const url of assetUrls) {
    await checkUrl({
      label: assetLabel(url),
      url,
      group: "asset",
      expectedCache: ["public", "max-age=31536000", "immutable"],
      expectCloudflareHit: true,
      warmFirst: true,
    });
  }

  for (const url of mediaUrls) {
    await checkUrl({
      label: mediaLabel(url),
      url: new URL(url, baseUrl).href,
      group: "media",
      expectedCache: ["public", "immutable"],
      expectCloudflareHit: true,
      warmFirst: true,
    });
  }

  if (mediaUrls.length === 0) {
    warnings.push("CACHE_MONITOR_MEDIA_URLS is not set, so tenant media transfer size and CDN hit checks were skipped.");
  }
}

async function checkUrl({
  label,
  url,
  group,
  expectedCache = [],
  expectedContentType,
  expectCloudflareHit = false,
  warmFirst = false,
}) {
  if (warmFirst) {
    await fetchWithTimeout(url).catch(() => undefined);
  }

  const response = await fetchWithTimeout(url);
  const body = await response.arrayBuffer();
  const cacheControl = response.headers.get("cache-control") ?? "";
  const contentType = response.headers.get("content-type") ?? "";
  const cfCacheStatus = response.headers.get("cf-cache-status") ?? "";
  const contentLength = response.headers.get("content-length");
  const transferredBytes = contentLength ? Number.parseInt(contentLength, 10) : body.byteLength;

  const check = {
    label,
    url,
    group,
    status: response.status,
    ok: response.ok,
    cacheControl,
    contentType,
    cfCacheStatus,
    transferredBytes: Number.isFinite(transferredBytes) ? transferredBytes : body.byteLength,
  };
  checks.push(check);

  if (!response.ok) {
    failures.push(`${label} returned HTTP ${response.status}.`);
  }

  for (const token of expectedCache) {
    if (!cacheControl.toLowerCase().includes(token.toLowerCase())) {
      failures.push(`${label} Cache-Control is ${JSON.stringify(cacheControl)}, expected ${token}.`);
    }
  }

  if (expectedContentType && !contentType.toLowerCase().startsWith(expectedContentType)) {
    failures.push(`${label} Content-Type is ${JSON.stringify(contentType)}, expected ${expectedContentType}.`);
  }

  if (expectCloudflareHit && cfCacheStatus) {
    const cacheStatus = cfCacheStatus.toUpperCase();
    if (!["HIT", "STALE", "REVALIDATED", "UPDATING"].includes(cacheStatus)) {
      warnings.push(`${label} cf-cache-status is ${cfCacheStatus}; expected a cache hit after warmup.`);
    }
  }

  return { check, response: new Response(body, response) };
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    return await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "blab-cache-monitor/1.0",
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

function extractAssetUrls(html) {
  const urls = new Set();
  const attrPattern = /\b(?:href|src)="([^"]*\/assets\/[^"]+)"/g;
  for (const match of html.matchAll(attrPattern)) {
    urls.add(new URL(match[1], baseUrl).href);
  }
  return [...urls].sort();
}

function buildSummary() {
  const cfObserved = checks.filter((check) => check.cfCacheStatus);
  const cfHits = cfObserved.filter((check) =>
    ["HIT", "STALE", "REVALIDATED", "UPDATING"].includes(check.cfCacheStatus.toUpperCase()),
  );
  const mediaChecks = checks.filter((check) => check.group === "media");
  const assetChecks = checks.filter((check) => check.group === "asset");

  return {
    baseUrl,
    startedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
    ok: failures.length === 0,
    cacheHitRatio: cfObserved.length > 0 ? cfHits.length / cfObserved.length : null,
    assetBytes: sumBytes(assetChecks),
    mediaBytes: sumBytes(mediaChecks),
    checks: checks.map(({ response, ...check }) => check),
    warnings,
    failures,
  };
}

function renderMarkdown(summary) {
  const lines = [
    "# Blab Cache Monitor",
    "",
    `Base URL: ${summary.baseUrl}`,
    `Status: ${summary.ok ? "pass" : "fail"}`,
    `Cloudflare hit ratio: ${summary.cacheHitRatio === null ? "not observed" : `${Math.round(summary.cacheHitRatio * 100)}%`}`,
    `Asset transfer: ${formatBytes(summary.assetBytes)}`,
    `Media transfer: ${summary.mediaBytes === 0 ? "not configured" : formatBytes(summary.mediaBytes)}`,
    "",
    "| Check | Status | Cache-Control | CF | Bytes |",
    "| --- | ---: | --- | --- | ---: |",
  ];

  for (const check of summary.checks) {
    lines.push([
      markdownCell(check.label),
      check.status,
      markdownCell(check.cacheControl || "-"),
      markdownCell(check.cfCacheStatus || "-"),
      formatBytes(check.transferredBytes),
    ].join(" | "));
  }

  if (summary.warnings.length > 0) {
    lines.push("", "## Warnings", ...summary.warnings.map((warning) => `- ${warning}`));
  }

  if (summary.failures.length > 0) {
    lines.push("", "## Failures", ...summary.failures.map((failure) => `- ${failure}`));
  }

  return lines.join("\n") + "\n";
}

function normalizeBaseUrl(value) {
  const url = new URL(value);
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url.href;
}

function parseList(value) {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function sumBytes(items) {
  return items.reduce((sum, item) => sum + (item.transferredBytes || 0), 0);
}

function assetLabel(url) {
  return `Asset ${path.basename(new URL(url).pathname)}`;
}

function mediaLabel(url) {
  return `Media ${path.basename(new URL(url, baseUrl).pathname)}`;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function markdownCell(value) {
  return String(value).replaceAll("|", "\\|");
}

async function writeArtifact(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, data);
}
