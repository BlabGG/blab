#!/usr/bin/env node

import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const e2eDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(e2eDir, "..");
const serverDir = path.join(repoRoot, "server");
const webDir = path.join(repoRoot, "web");
const tmpDir = path.join(e2eDir, ".tmp");

const apiPort = numberEnv("LIGHTHOUSE_API_PORT", 8092);
const webPort = numberEnv("LIGHTHOUSE_WEB_PORT", 5182);
const apiBase = `http://127.0.0.1:${apiPort}`;
const appBase = `http://127.0.0.1:${webPort}`;
const outputDir = path.resolve(process.env.LIGHTHOUSE_OUTPUT_DIR ?? path.join(e2eDir, "lighthouse-results", "latest"));
const budgetMode = process.env.LIGHTHOUSE_BUDGET_MODE === "strict" ? "strict" : "warn";
const skipBuild = process.env.LIGHTHOUSE_SKIP_BUILD === "true";
const categories = ["performance", "accessibility", "best-practices", "seo"];

const processes = [];

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await stopProcesses();
  process.exit(process.exitCode ?? 0);
});

async function main() {
  process.env.CHROME_PATH ||= chromium.executablePath();

  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });
  await mkdir(tmpDir, { recursive: true });
  await rm(path.join(tmpDir, "lighthouse.db"), { force: true });
  await rm(path.join(tmpDir, "lighthouse.db-shm"), { force: true });
  await rm(path.join(tmpDir, "lighthouse.db-wal"), { force: true });

  if (!skipBuild) {
    await runCommand("npm", ["run", "-w", "web", "build"], { cwd: repoRoot });
  }

  startProcess("go", ["run", "./cmd/server"], {
    cwd: serverDir,
    env: {
      DATABASE_PATH: path.join(tmpDir, "lighthouse.db"),
      PORT: String(apiPort),
      RATE_LIMIT: "false",
      LOG_LEVEL: process.env.LOG_LEVEL ?? "warn",
      CGO_ENABLED: "1",
    },
    name: "api",
  });

  startProcess("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], {
    cwd: webDir,
    env: {
      VITE_API_PROXY_TARGET: apiBase,
      VITE_RTC_PROXY_TARGET: apiBase,
    },
    name: "web",
  });

  await waitForOk(`${apiBase}/api/health`);
  await waitForOk(appBase);

  const fixture = await seedFixture();
  const reports = [
    {
      id: "authenticated-mobile",
      title: "Authenticated mobile app",
      url: fixture.chatUrl,
      formFactor: "mobile",
      auth: fixture.auth,
      budget: mobileBudget(),
    },
    {
      id: "authenticated-desktop",
      title: "Authenticated desktop app",
      url: fixture.chatUrl,
      formFactor: "desktop",
      auth: fixture.auth,
      budget: desktopBudget(),
    },
    {
      id: "unauth-add-server-mobile",
      title: "Unauthenticated add-server mobile",
      url: `${appBase}/add-server`,
      formFactor: "mobile",
      budget: mobileBudget(),
    },
  ];

  const results = [];
  for (const report of reports) {
    results.push(await runReport(report));
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    appBase,
    budgetMode,
    reports: results,
  };

  await writeFile(path.join(outputDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  await writeFile(path.join(outputDir, "summary.md"), renderSummary(summary));

  const budgetMisses = results.flatMap((result) => result.budgetWarnings.map((warning) => `${result.title}: ${warning}`));
  if (budgetMisses.length > 0) {
    console.warn(`\nLighthouse budgets reported ${budgetMisses.length} warning(s):`);
    for (const warning of budgetMisses) console.warn(`- ${warning}`);
  }

  if (budgetMisses.length > 0 && budgetMode === "strict") {
    process.exitCode = 1;
  }
}

async function seedFixture() {
  const auth = await signupOrLogin("lighthouse_admin", "lighthouse-pass-123");
  const room = await apiJson("/api/rooms", {
    method: "POST",
    token: auth.token,
    body: {
      name: "lighthouse-baseline",
      type: "text",
      categoryId: "cat_text",
    },
  });

  for (const content of [
    "Welcome to the Lighthouse baseline room.",
    "This controlled thread keeps the first render predictable for performance budgets.",
    "The baseline covers text chat, room chrome, sidebars, and composer controls.",
  ]) {
    await apiJson(`/api/rooms/${room.id}/messages`, {
      method: "POST",
      token: auth.token,
      body: { content },
    });
  }

  return {
    auth,
    chatUrl: `${appBase}/servers/${encodeServerUrl(appBase)}/channels/${room.id}`,
  };
}

async function signupOrLogin(username, password) {
  const signup = await fetch(`${apiBase}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, rememberMe: true }),
  });
  if (signup.ok) return signup.json();
  if (signup.status !== 409 && signup.status !== 400) {
    throw new Error(`Signup failed (${signup.status}): ${await signup.text()}`);
  }

  const login = await fetch(`${apiBase}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, rememberMe: true }),
  });
  if (!login.ok) {
    throw new Error(`Login failed (${login.status}): ${await login.text()}`);
  }
  return login.json();
}

async function apiJson(urlPath, { method = "GET", token, body } = {}) {
  const response = await fetch(`${apiBase}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(`${method} ${urlPath} failed (${response.status}): ${await response.text()}`);
  }
  return response.json();
}

async function runReport(report) {
  console.log(`\nRunning Lighthouse: ${report.title}`);
  const userDataDir = path.join(tmpDir, `chrome-${report.id}`);
  await rm(userDataDir, { recursive: true, force: true });
  await mkdir(userDataDir, { recursive: true });

  if (report.auth) {
    const seedChrome = await launchChrome(userDataDir);
    try {
      await seedBrowserStorage(seedChrome.port, report.auth);
    } finally {
      try {
        await seedChrome.kill();
      } catch {
        // The seed browser may already be closed by the CDP session.
      }
    }
  }

  const chrome = await launchChrome(userDataDir);

  try {
    if (report.auth) {
      await seedBrowserStorage(chrome.port, report.auth);
    }

    const result = await lighthouse(report.url, {
      port: chrome.port,
      output: ["json", "html"],
      logLevel: "error",
      disableStorageReset: Boolean(report.auth),
    }, lighthouseConfig(report.formFactor));

    const lhr = result.lhr;
    const [jsonReport, htmlReport] = Array.isArray(result.report) ? result.report : [result.report, ""];
    await writeFile(path.join(outputDir, `${report.id}.json`), jsonReport);
    await writeFile(path.join(outputDir, `${report.id}.html`), htmlReport);

    const metrics = collectMetrics(lhr);
    const budgetWarnings = evaluateBudget(metrics, report.budget);
    return {
      id: report.id,
      title: report.title,
      url: report.url,
      formFactor: report.formFactor,
      json: `${report.id}.json`,
      html: `${report.id}.html`,
      metrics,
      budget: report.budget,
      budgetWarnings,
    };
  } finally {
    await chrome.kill();
  }
}

async function launchChrome(userDataDir) {
  return chromeLauncher.launch({
    chromePath: process.env.CHROME_PATH,
    userDataDir,
    chromeFlags: [
      "--headless=new",
      "--disable-background-networking",
      "--disable-default-apps",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-gpu",
      "--disable-popup-blocking",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-sandbox",
    ],
  });
}

async function seedBrowserStorage(port, auth) {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0] ?? await browser.newContext();
  const page = await context.newPage();
  await page.goto(appBase, { waitUntil: "domcontentloaded" });
  await page.evaluate(({ appBase, auth }) => {
    const server = {
      url: appBase,
      name: "Blab",
      token: auth.token,
      username: auth.user.username,
      userId: auth.user.id,
      avatarUrl: auth.user.avatarUrl || "",
      order: 0,
    };
    localStorage.setItem("blab_servers", JSON.stringify({
      state: {
        servers: [server],
        activeServerUrl: server.url,
      },
      version: 0,
    }));
  }, { appBase, auth });
  await page.close();
  await browser.close();
}

function lighthouseConfig(formFactor) {
  const mobile = formFactor === "mobile";
  return {
    extends: "lighthouse:default",
    settings: {
      onlyCategories: categories,
      formFactor,
      throttlingMethod: "simulate",
      screenEmulation: mobile
        ? { mobile: true, width: 390, height: 844, deviceScaleFactor: 3, disabled: false }
        : { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
    },
  };
}

function collectMetrics(lhr) {
  const audits = lhr.audits;
  return {
    performance: score(lhr.categories.performance),
    accessibility: score(lhr.categories.accessibility),
    bestPractices: score(lhr.categories["best-practices"]),
    seo: score(lhr.categories.seo),
    fcpMs: numeric(audits["first-contentful-paint"]),
    lcpMs: numeric(audits["largest-contentful-paint"]),
    tbtMs: numeric(audits["total-blocking-time"]),
    cls: numeric(audits["cumulative-layout-shift"]),
    speedIndexMs: numeric(audits["speed-index"]),
    totalBytes: numeric(audits["total-byte-weight"]),
    scriptBytes: resourceBytes(audits["resource-summary"], "script"),
    imageBytes: resourceBytes(audits["resource-summary"], "image"),
    imageWasteBytes: imageWasteBytes(audits),
    cacheTtlScore: score(audits["uses-long-cache-ttl"]),
    forcedReflow: score(audits["forced-reflow-insight"]),
  };
}

function evaluateBudget(metrics, budget) {
  const warnings = [];
  minScore(warnings, "performance", metrics.performance, budget.performance);
  maxValue(warnings, "largest-contentful-paint", metrics.lcpMs, budget.lcpMs, "ms");
  maxValue(warnings, "total-blocking-time", metrics.tbtMs, budget.tbtMs, "ms");
  maxValue(warnings, "total-byte-weight", metrics.totalBytes, budget.totalBytes, "bytes");
  maxValue(warnings, "script transfer", metrics.scriptBytes, budget.scriptBytes, "bytes");
  maxValue(warnings, "image transfer", metrics.imageBytes, budget.imageBytes, "bytes");
  maxValue(warnings, "image waste", metrics.imageWasteBytes, budget.imageWasteBytes, "bytes");
  minScore(warnings, "forced reflow", metrics.forcedReflow, 1);
  return warnings;
}

function mobileBudget() {
  return {
    performance: 0.95,
    lcpMs: 2500,
    tbtMs: 100,
    totalBytes: 1_800_000,
    scriptBytes: 1_200_000,
    imageBytes: 300_000,
    imageWasteBytes: 100 * 1024,
  };
}

function desktopBudget() {
  return {
    performance: 0.98,
    lcpMs: 1200,
    tbtMs: 100,
    totalBytes: 1_800_000,
    scriptBytes: 1_200_000,
    imageBytes: 300_000,
    imageWasteBytes: 100 * 1024,
  };
}

function score(item) {
  if (!item || typeof item.score !== "number") return null;
  return Math.round(item.score * 100);
}

function numeric(audit) {
  return typeof audit?.numericValue === "number" ? Math.round(audit.numericValue) : null;
}

function resourceBytes(audit, resourceType) {
  const items = audit?.details?.items;
  if (!Array.isArray(items)) return null;
  const item = items.find((entry) => entry.resourceType === resourceType);
  return typeof item?.transferSize === "number" ? Math.round(item.transferSize) : null;
}

function imageWasteBytes(audits) {
  const auditIds = [
    "uses-optimized-images",
    "uses-responsive-images",
    "modern-image-formats",
    "offscreen-images",
    "efficient-animated-content",
  ];
  let total = 0;
  for (const id of auditIds) {
    const items = audits[id]?.details?.items;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (typeof item.wastedBytes === "number") total += item.wastedBytes;
    }
  }
  return Math.round(total);
}

function minScore(warnings, label, actual, minimum) {
  if (actual === null) {
    warnings.push(`${label} missing`);
    return;
  }
  const minimumScore = Math.round(minimum * 100);
  if (actual < minimumScore) warnings.push(`${label} ${actual} below ${minimumScore}`);
}

function maxValue(warnings, label, actual, maximum, unit) {
  if (actual === null) {
    warnings.push(`${label} missing`);
    return;
  }
  if (actual > maximum) warnings.push(`${label} ${actual}${unit} above ${maximum}${unit}`);
}

function renderSummary(summary) {
  const lines = [
    "# Lighthouse Baseline",
    "",
    `Generated: ${summary.generatedAt}`,
    `Budget mode: ${summary.budgetMode}`,
    "",
    "| Flow | Perf | A11y | BP | SEO | LCP | TBT | Reflow | Bytes | Image waste | Budget |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
  ];

  for (const report of summary.reports) {
    lines.push([
      report.title,
      metric(report.metrics.performance),
      metric(report.metrics.accessibility),
      metric(report.metrics.bestPractices),
      metric(report.metrics.seo),
      ms(report.metrics.lcpMs),
      ms(report.metrics.tbtMs),
      metric(report.metrics.forcedReflow),
      bytes(report.metrics.totalBytes),
      bytes(report.metrics.imageWasteBytes),
      report.budgetWarnings.length === 0 ? "pass" : `${report.budgetWarnings.length} warning(s)`,
    ].join(" | "));
  }

  const warnings = summary.reports.flatMap((report) =>
    report.budgetWarnings.map((warning) => `${report.title}: ${warning}`),
  );
  if (warnings.length > 0) {
    lines.push("", "## Budget Warnings", ...warnings.map((warning) => `- ${warning}`));
  }

  lines.push("", "Artifacts are written next to this summary as JSON and HTML reports.");
  return lines.join("\n") + "\n";
}

function metric(value) {
  return value === null ? "-" : String(value);
}

function ms(value) {
  return value === null ? "-" : `${value} ms`;
}

function bytes(value) {
  if (value === null) return "-";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / 1024 / 1024).toFixed(2)} MiB`;
}

function encodeServerUrl(url) {
  return Buffer.from(url, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function waitForOk(url, timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Keep waiting while the server starts.
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function runCommand(command, args, { cwd, env = {} }) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: "inherit",
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
    child.on("error", reject);
  });
}

function startProcess(command, args, { cwd, env = {}, name }) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => prefixOutput(name, chunk, process.stdout));
  child.stderr.on("data", (chunk) => prefixOutput(name, chunk, process.stderr));
  child.on("exit", (code, signal) => {
    if (code !== 0 && signal !== "SIGTERM") {
      console.error(`[${name}] exited with ${code ?? signal}`);
    }
  });
  processes.push(child);
  return child;
}

async function stopProcesses() {
  await Promise.all(processes.map((child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode) {
      resolve();
      return;
    }
    child.once("exit", resolve);
    child.kill("SIGTERM");
    setTimeout(() => {
      if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
    }, 3000).unref();
  })));
}

function prefixOutput(name, chunk, stream) {
  for (const line of chunk.toString().split(/\r?\n/)) {
    if (line.trim()) stream.write(`[${name}] ${line}\n`);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function numberEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) ? value : fallback;
}
