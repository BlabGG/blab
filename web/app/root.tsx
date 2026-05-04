import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import "@livekit/components-styles";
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
        <link rel="manifest" href="/manifest.webmanifest" />
        <Meta />
        <Links />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var s = document.createElement('style');
                s.id = 'app-height';
                document.head.appendChild(s);
                if (window.visualViewport) {
                  function setAppHeight() {
                    s.textContent = ':root{--app-height:' + window.visualViewport.height + 'px}';
                    window.scrollTo(0, 0);
                  }
                  setAppHeight();
                  window.visualViewport.addEventListener('resize', setAppHeight);
                }
                document.addEventListener('scroll', function() {
                  if (window.scrollY !== 0) window.scrollTo(0, 0);
                });
              })();
            `,
          }}
        />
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
