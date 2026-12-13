import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LegalPage } from "@/features/legal/LegalPage";
import { NotFoundPage } from "@/features/legal/NotFoundPage";
import {
  LEGAL_CONTACT,
  PRIVACY_POLICY,
  TERMS_OF_SERVICE,
} from "@/features/legal/legalContent";
import { WelcomeEntryView } from "@/features/onboarding/WelcomeEntryView";

describe("LegalPage", () => {
  it.each([PRIVACY_POLICY, TERMS_OF_SERVICE])(
    "renders $title with every section and a mailto link",
    (doc) => {
      const { container } = render(<LegalPage doc={doc} />);
      expect(
        screen.getByRole("heading", { level: 1, name: doc.title })
      ).toBeInTheDocument();
      const headings = Array.from(container.querySelectorAll("h2")).map(
        (h) => h.textContent
      );
      expect(headings).toEqual(doc.sections.map((s) => s.heading));
      expect(
        container.querySelector(`a[href="mailto:${LEGAL_CONTACT.email}"]`)
      ).not.toBeNull();
      expect(document.title).toBe(`${doc.title} · Splitr`);
    }
  );
});

describe("NotFoundPage", () => {
  it("links back to the app and marks the page noindex", () => {
    render(<NotFoundPage />);
    expect(screen.getByRole("link", { name: "Go to Splitr" })).toHaveAttribute(
      "href",
      "/"
    );
    expect(document.title).toBe("Page not found · Splitr");
    expect(document.head.querySelector('meta[name="robots"]')).not.toBeNull();
  });
});

describe("WelcomeEntryView consent links", () => {
  it("links the Terms and Privacy Policy in a new tab", () => {
    render(<WelcomeEntryView />);
    const terms = screen.getAllByRole("link", { name: "Terms" });
    const privacy = screen.getByRole("link", { name: "Privacy Policy" });
    expect(terms[0]).toHaveAttribute("href", "/terms");
    expect(terms[0]).toHaveAttribute("target", "_blank");
    expect(privacy).toHaveAttribute("href", "/privacy");
    expect(privacy).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });
});
