import * as Sentry from "@sentry/react-router";
import type { unstable_ClientInstrumentation } from "react-router";
import type { User } from "../types";

type SentryBrowserOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;
type SentryBeforeSendEvent = Parameters<NonNullable<SentryBrowserOptions["beforeSend"]>>[0];
type SentryBreadcrumb = Sentry.Breadcrumb;

export type BlabSentrySurface = "web" | "desktop-renderer" | "hosting-web";

const reactRouterTracingIntegration = (
  Sentry as typeof Sentry & {
    reactRouterTracingIntegration?: typeof Sentry.reactRouterTracingIntegration;
  }
).reactRouterTracingIntegration;

const sentryTracingIntegration = reactRouterTracingIntegration?.({
  useInstrumentationAPI: true,
}) ?? null;

export const sentryReactRouterInstrumentation: unstable_ClientInstrumentation =
  sentryTracingIntegration?.clientInstrumentation ?? {};

const env = import.meta.env as ImportMetaEnv & Record<string, string | boolean | undefined>;

function envString(name: string): string | undefined {
  const value = env[name];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function envBool(name: string, fallback: boolean): boolean {
  const value = envString(name);
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function envSampleRate(name: string, fallback: number): number {
  const value = envString(name);
  if (!value) return fallback;
  const rate = Number(value);
  return Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : fallback;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function redactedUrl(value: string): string {
  return value
    .replace(/([?&](?:token|access_token|auth)=)[^&#]+/gi, "$1[Filtered]")
    .replace(/(Bearer%20)[^&#]+/gi, "$1[Filtered]");
}

function serverOrigin(serverUrl: string): string | null {
  try {
    return new URL(serverUrl).origin;
  } catch {
    return null;
  }
}

function persistedServerOrigins(): string[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem("blab_servers");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as {
      state?: { servers?: Array<{ url?: string }> };
    };
    return Array.from(
      new Set(
        (parsed.state?.servers ?? [])
          .map((server) => server.url ? serverOrigin(server.url) : null)
          .filter((origin): origin is string => Boolean(origin)),
      ),
    );
  } catch {
    return [];
  }
}

function configuredTraceTargets(): Array<string | RegExp> {
  const targets: Array<string | RegExp> = [/^\//];
  const configured = envString("VITE_SENTRY_TRACE_TARGETS");
  const origins = [
    typeof window !== "undefined" ? window.location.origin : null,
    ...persistedServerOrigins(),
    ...(configured?.split(",") ?? []),
  ]
    .map((origin) => origin?.trim())
    .filter((origin): origin is string => Boolean(origin));

  for (const origin of Array.from(new Set(origins))) {
    const normalized = serverOrigin(origin) ?? origin.replace(/\/+$/, "");
    targets.push(new RegExp(`^${escapeRegex(normalized)}/api(?:/|$)`));
  }

  return targets;
}

function sanitizeBreadcrumb(breadcrumb: SentryBreadcrumb): SentryBreadcrumb {
  if (!breadcrumb.data) return breadcrumb;

  const data = { ...breadcrumb.data };
  for (const key of ["url", "from", "to"]) {
    if (typeof data[key] === "string") {
      data[key] = redactedUrl(data[key] as string);
    }
  }

  return { ...breadcrumb, data };
}

function sanitizeEvent(event: SentryBeforeSendEvent): SentryBeforeSendEvent {
  if (event.request?.url) {
    event.request.url = redactedUrl(event.request.url);
  }

  if (event.request?.headers) {
    for (const key of Object.keys(event.request.headers)) {
      if (/authorization|cookie|token|secret|password/i.test(key)) {
        event.request.headers[key] = "[Filtered]";
      }
    }
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(sanitizeBreadcrumb);
  }

  return event;
}

export function getBrowserSentryOptions(surface: BlabSentrySurface): SentryBrowserOptions | null {
  const dsn = envString("VITE_SENTRY_DSN");
  if (!dsn) return null;

  const isDev = Boolean(env.DEV);
  const environment = envString("VITE_SENTRY_ENVIRONMENT") ?? env.MODE ?? "development";
  const release = envString("VITE_SENTRY_RELEASE") ?? envString("SENTRY_RELEASE");

  return {
    dsn,
    environment,
    release,
    sendDefaultPii: envBool("VITE_SENTRY_SEND_DEFAULT_PII", false),
    integrations: [
      ...(sentryTracingIntegration ? [sentryTracingIntegration] : []),
      Sentry.replayIntegration({
        maskAllText: envBool("VITE_SENTRY_REPLAY_MASK_TEXT", true),
        blockAllMedia: envBool("VITE_SENTRY_REPLAY_BLOCK_MEDIA", true),
      }),
      Sentry.browserProfilingIntegration(),
      Sentry.feedbackIntegration({
        autoInject: envBool("VITE_SENTRY_FEEDBACK_ENABLED", true),
        colorScheme: "system",
        enableScreenshot: envBool("VITE_SENTRY_FEEDBACK_SCREENSHOT", true),
        showBranding: false,
      }),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    enableLogs: envBool("VITE_SENTRY_LOGS_ENABLED", true),
    tracesSampleRate: envSampleRate(
      "VITE_SENTRY_TRACES_SAMPLE_RATE",
      isDev ? 1.0 : 0.2,
    ),
    tracePropagationTargets: configuredTraceTargets(),
    replaysSessionSampleRate: envSampleRate(
      "VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE",
      isDev ? 0.1 : 0.02,
    ),
    replaysOnErrorSampleRate: envSampleRate(
      "VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE",
      1.0,
    ),
    profileSessionSampleRate: envSampleRate(
      "VITE_SENTRY_PROFILES_SAMPLE_RATE",
      isDev ? 0 : 0.02,
    ),
    profileLifecycle: "trace",
    beforeBreadcrumb: sanitizeBreadcrumb,
    beforeSend: sanitizeEvent,
    initialScope: {
      tags: {
        app: "blab",
        surface,
      },
    },
  };
}

export function initBrowserSentry(surface: BlabSentrySurface = "web"): void {
  const options = getBrowserSentryOptions(surface);
  if (!options) return;

  Sentry.init(options);
}

export function captureError(context: string, error: unknown): void {
  Sentry.captureException(error, {
    tags: { context },
  });
}

export function addSentryBreadcrumb(breadcrumb: SentryBreadcrumb): void {
  Sentry.addBreadcrumb(sanitizeBreadcrumb(breadcrumb));
}

export function startSentrySpan<T>(
  options: Parameters<typeof Sentry.startSpan>[0],
  callback: (span: Sentry.Span) => T,
): T {
  return Sentry.startSpan(options, callback);
}

export function setSentryUser(user: User | null): void {
  Sentry.setUser(user ? { id: user.id, username: user.username } : null);
}

export function setActiveServerContext(
  serverUrl: string | null,
  serverName?: string,
): void {
  const origin = serverUrl ? serverOrigin(serverUrl) : null;

  Sentry.setContext("blab.server", {
    origin,
    name: serverName,
  });

  Sentry.setTags({
    "blab.server_origin": origin ?? "none",
    "blab.server_name": serverName ?? "unknown",
  });
}
