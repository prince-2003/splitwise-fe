import { describe, expect, it } from "vitest";
import { resolvePublicRoute } from "@/app/routing/publicRoutes";

describe("resolvePublicRoute", () => {
  it("leaves the app root alone", () => {
    expect(resolvePublicRoute("/")).toBeNull();
    expect(resolvePublicRoute("")).toBeNull();
    expect(resolvePublicRoute("/index.html")).toBeNull();
  });

  it("resolves legal pages, ignoring case and trailing slashes", () => {
    expect(resolvePublicRoute("/privacy")).toBe("privacy");
    expect(resolvePublicRoute("/privacy/")).toBe("privacy");
    expect(resolvePublicRoute("/Terms")).toBe("terms");
    expect(resolvePublicRoute("/TERMS/")).toBe("terms");
  });

  it("treats everything else as not found", () => {
    expect(resolvePublicRoute("/foo")).toBe("notFound");
    expect(resolvePublicRoute("/privacy/extra")).toBe("notFound");
    expect(resolvePublicRoute("/terms.html")).toBe("notFound");
  });
});
