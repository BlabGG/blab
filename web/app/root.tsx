import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import * as Sentry from "@sentry/react-router";
import type { CSSProperties } from "react";
import "./styles/global.css";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <meta name="theme-color" content="#0f121a" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#f7f8fc" media="(prefers-color-scheme: light)" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" href="/pwa-192x192.png" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function HydrateFallback() {
  return null;
}

export default function Root() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: { error: unknown }) {
  let title = "Something went wrong";
  let detail = "Blab hit an unexpected error.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    title = error.status === 404 ? "Not found" : "Request failed";
    detail = error.statusText || detail;
  } else if (error instanceof Error) {
    Sentry.captureException(error);
    if (import.meta.env.DEV) {
      detail = error.message;
      stack = error.stack;
    }
  }

  return (
    <main style={errorStyles.shell}>
      <section style={errorStyles.panel}>
        <h1 style={errorStyles.title}>{title}</h1>
        <p style={errorStyles.detail}>{detail}</p>
        {stack ? <pre style={errorStyles.stack}>{stack}</pre> : null}
      </section>
    </main>
  );
}

const errorStyles = {
  shell: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    padding: "var(--space-6)",
    background: "var(--bg)",
    color: "var(--text)",
  },
  panel: {
    width: "min(560px, 100%)",
  },
  title: {
    fontSize: "var(--font-size-2xl)",
    margin: "0 0 var(--space-2)",
  },
  detail: {
    color: "var(--text-muted)",
    margin: 0,
  },
  stack: {
    marginTop: "var(--space-4)",
    overflow: "auto",
    fontSize: "var(--font-size-xs)",
  },
} satisfies Record<string, CSSProperties>;
