import { readFileSync } from "node:fs";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useLandingVisibility } from "@/app/lifecycle/useLandingVisibility";

const read = (path: string) => readFileSync(path, "utf8");
const page = new DOMParser().parseFromString(read("index.html"), "text/html");
const root = document.documentElement;
const boot = () => new Function(read("public/theme-init.js"))();
const hidden = () => root.classList.contains("no-landing");
const canonical = () => document.querySelector('link[rel="canonical"]')?.getAttribute("href");

beforeEach(() => {
  localStorage.clear();
  root.className = "";
  document.head.innerHTML = "";
});
afterEach(() => window.history.replaceState(null, "", "/"));

describe("what search engines read", () => {
  it("names what the app does in the title and description", () => {
    expect(page.title).toBe("Splitr — Free Expense Splitter & UPI Bill Split App");
    expect(page.querySelector('meta[name="description"]')?.getAttribute("content")).toMatch(/split.*UPI/i);
  });

  it("has landing text and questions in the HTML itself", () => {
    const landing = page.querySelector("#landing")!;
    expect(landing.querySelector("h2")).not.toBeNull();
    expect(landing.querySelectorAll("h3").length).toBeGreaterThanOrEqual(4);
  });
});

describe("landing text visibility", () => {
  it("shows to a new visitor on the home page only", () => {
    boot();
    expect(hidden()).toBe(false);
    expect(canonical()).toBe(`${window.location.origin}/`);
  });

  it.each(["/privacy", "/?group=abc&secret=x"])("is hidden on %s", (url) => {
    window.history.replaceState(null, "", url);
    boot();
    expect(hidden()).toBe(true);
    expect(canonical()).toBe(window.location.origin + window.location.pathname);
  });

  it("is hidden before first paint for someone signed in", () => {
    localStorage.setItem("splitr-backend-v1", JSON.stringify({ state: { currentUser: { id: "u1" } } }));
    boot();
    expect(hidden()).toBe(true);
  });

  it("follows signing in and out without a reload", () => {
    const { rerender } = renderHook(({ inApp }) => useLandingVisibility(inApp), {
      initialProps: { inApp: false },
    });
    expect(hidden()).toBe(false);
    rerender({ inApp: true });
    expect(hidden()).toBe(true);
    rerender({ inApp: false });
    expect(hidden()).toBe(false);
  });
});
