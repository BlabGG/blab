import { captureError } from "../observability/sentry";

export function logError(context: string, error: unknown): void {
  captureError(context, error);

  if (import.meta.env.DEV) {
    console.error(`[${context}]`, error);
  }
}
