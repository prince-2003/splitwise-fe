import { readFileSync } from "fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/Button";

describe("rupee glyph", () => {
  // The latin font files have no ₹; without these faces the device draws it in another font.
  it("ships the rupee sign for every weight the app uses", () => {
    const css = readFileSync("src/index.css", "utf-8");
    const faces = css.match(/@font-face\s*{[^}]*U\+20B9[^}]*}/g) ?? [];
    expect(faces.map((f) => /font-weight:\s*(\d+)/.exec(f)?.[1])).toEqual(["400", "500", "600", "700"]);
  });
});

describe("status bar", () => {
  it("matches the page header in both themes", () => {
    for (const file of ["src/lib/theme.ts", "public/theme-init.js", "index.html", "vite.config.ts"]) {
      expect(readFileSync(file, "utf-8"), file).not.toContain("#121316");
    }
  });
});

describe("Button while loading", () => {
  it("keeps its label's width and reads only the loading text", () => {
    render(
      <Button loading loadingText="Saving...">
        Save changes
      </Button>
    );
    const button = screen.getByRole("button", { name: "Saving..." });
    expect(button.querySelector(".invisible")).toHaveTextContent("Save changes");
  });
});
