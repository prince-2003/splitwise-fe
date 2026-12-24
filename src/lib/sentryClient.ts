/**
 * The only module that imports the Sentry SDK. It is loaded with a dynamic
 * import from errorReporting.ts; named imports (rather than a namespace
 * reference held at runtime) let the bundler tree-shake the SDK down to
 * what is actually used.
 */
import { captureException, init, type BrowserOptions } from "@sentry/browser";

export function startSentry(options: BrowserOptions): {
  captureException: typeof captureException;
} {
  init(options);
  return { captureException };
}
