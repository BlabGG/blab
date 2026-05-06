import { init as initElectronRenderer } from "@sentry/electron/renderer";
import { init as initReactRouter } from "@sentry/react-router";
import { getBrowserSentryOptions } from "@web/observability/sentry";

export function initDesktopRendererSentry(): void {
  const options = getBrowserSentryOptions("desktop-renderer");
  if (!options) return;

  initElectronRenderer(options, initReactRouter);
}
