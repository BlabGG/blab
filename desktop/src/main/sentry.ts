import * as Sentry from "@sentry/electron/main";

type MainOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;
type MainBeforeSendEvent = Parameters<NonNullable<MainOptions["beforeSend"]>>[0];

function envString(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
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

function redactUrl(value: string): string {
  return value.replace(/([?&](?:token|access_token|auth)=)[^&#]+/gi, "$1[Filtered]");
}

function sanitizeEvent(event: MainBeforeSendEvent): MainBeforeSendEvent {
  if (event.request?.url) {
    event.request.url = redactUrl(event.request.url);
  }

  if (event.request?.headers) {
    for (const key of Object.keys(event.request.headers)) {
      if (/authorization|cookie|token|secret|password/i.test(key)) {
        event.request.headers[key] = "[Filtered]";
      }
    }
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map((breadcrumb) => {
      if (!breadcrumb.data) return breadcrumb;
      const data = { ...breadcrumb.data };
      if (typeof data.url === "string") data.url = redactUrl(data.url);
      return { ...breadcrumb, data };
    });
  }

  return event;
}

export function initMainSentry(): void {
  const dsn = envString("SENTRY_DSN") ?? envString("VITE_SENTRY_DSN");
  if (!dsn) return;

  const environment =
    envString("SENTRY_ENVIRONMENT") ??
    envString("VITE_SENTRY_ENVIRONMENT") ??
    process.env.NODE_ENV ??
    "development";
  const release =
    envString("SENTRY_RELEASE") ??
    envString("VITE_SENTRY_RELEASE") ??
    envString("npm_package_version");

  Sentry.init({
    dsn,
    environment,
    release,
    sendDefaultPii: envBool("SENTRY_SEND_DEFAULT_PII", false),
    enableLogs: envBool("SENTRY_LOGS_ENABLED", true),
    enableRendererProfiling: envBool("SENTRY_RENDERER_PROFILING", true),
    attachScreenshot: envBool("SENTRY_ATTACH_SCREENSHOT", false),
    debug: envBool("SENTRY_DEBUG", false),
    tracesSampleRate: envSampleRate("SENTRY_TRACES_SAMPLE_RATE", 0.2),
    integrations: [
      Sentry.startupTracingIntegration({ timeoutSeconds: 15 }),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    beforeSend: sanitizeEvent,
    initialScope: {
      tags: {
        app: "blab",
        surface: "desktop-main",
      },
    },
  });
}
