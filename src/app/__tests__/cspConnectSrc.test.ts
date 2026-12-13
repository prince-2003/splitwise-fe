// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildConnectSrc } from "../../../vite.config";

describe("CSP connect-src", () => {
  const dsn = "https://abc123@o123.ingest.de.sentry.io/456";
  it("includes the Sentry origin when the DSN is set", () => {
    expect(
      buildConnectSrc({ VITE_API_URL: "https://api.x.app", VITE_SENTRY_DSN: dsn }, false)
    ).toContain("https://o123.ingest.de.sentry.io");
  });
  it("does not otherwise", () => {
    expect(
      buildConnectSrc({ VITE_API_URL: "https://api.x.app" }, false).join(" ")
    ).not.toContain("sentry");
  });
});
