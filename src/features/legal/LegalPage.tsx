import { Fragment, useEffect, type ReactNode } from "react";
import { BrandLogo } from "@/ui/BrandLogo";
import {
  LEGAL_CONTACT,
  LEGAL_LAST_UPDATED,
  type LegalDoc,
} from "@/features/legal/legalContent";

const LINK_CLASS =
  "font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm";

/** Turns occurrences of the contact email into mailto links. */
function withMailtoLinks(text: string): ReactNode {
  const parts = text.split(LEGAL_CONTACT.email);
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <a href={`mailto:${LEGAL_CONTACT.email}`} className={LINK_CLASS}>
          {LEGAL_CONTACT.email}
        </a>
      )}
      {part}
    </Fragment>
  ));
}

export function LegalPage({ doc }: { doc: LegalDoc }) {
  useEffect(() => {
    document.title = `${doc.title} · Splitr`;
  }, [doc.title]);

  return (
    <div className="min-h-screen bg-alabaster text-light-on-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 py-6 sm:py-10">
        <header>
          <a
            href="/"
            className="inline-flex items-center gap-2.5 rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <BrandLogo size={32} />
            <span className="text-title-md font-semibold tracking-tight">
              Splitr
            </span>
          </a>
        </header>

        <main className="mt-8">
          <h1 className="text-headline-md font-bold tracking-tight">
            {doc.title}
          </h1>
          <p className="mt-1 text-body-sm text-light-on-surface-muted">
            Last updated {LEGAL_LAST_UPDATED}
          </p>

          <div className="mt-5 rounded-xl border border-warm-stone bg-light-surface-card p-4 text-body-md leading-relaxed">
            {withMailtoLinks(doc.summary)}
          </div>

          {doc.sections.map((section) => (
            <section key={section.heading} className="mt-8">
              <h2 className="text-title-md font-semibold">{section.heading}</h2>
              <div className="mt-2 space-y-3 text-body-md leading-relaxed text-light-on-surface">
                {section.blocks.map((block, i) =>
                  block.type === "p" ? (
                    <p key={i}>{withMailtoLinks(block.text)}</p>
                  ) : (
                    <ul key={i} className="list-disc space-y-1.5 pl-5">
                      {block.items.map((item, j) => (
                        <li key={j}>{withMailtoLinks(item)}</li>
                      ))}
                    </ul>
                  )
                )}
              </div>
            </section>
          ))}
        </main>

        <footer className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-warm-stone pt-4 text-body-sm text-light-on-surface-muted">
          <a href="/privacy" className={LINK_CLASS}>
            Privacy
          </a>
          <span aria-hidden="true">·</span>
          <a href="/terms" className={LINK_CLASS}>
            Terms
          </a>
          <span aria-hidden="true">·</span>
          <a href="/" className={LINK_CLASS}>
            Back to Splitr
          </a>
        </footer>
      </div>
    </div>
  );
}
