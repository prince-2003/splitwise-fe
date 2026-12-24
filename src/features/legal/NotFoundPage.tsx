import { useEffect } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { EmptyArt } from "@/components/EmptyArt";

const LINK_CLASS =
  "font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm";

export function NotFoundPage() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Page not found · Splitr";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => {
      document.title = previousTitle;
      meta.remove();
    };
  }, []);

  return (
    <div className="min-h-screen bg-alabaster text-light-on-surface flex flex-col items-center justify-center px-4 text-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <BrandLogo size={48} />
      <EmptyArt kind="not-found" className="mt-6 [--plate:var(--color-alabaster)]" />
      <h1 className="mt-4 text-headline-md font-bold tracking-tight">
        Page not found
      </h1>
      <p className="mt-2 max-w-sm text-body-md text-light-on-surface-muted">
        The link may be broken, or the page has moved.
      </p>
      <a
        href="/"
        className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-obsidian px-6 min-h-tap font-semibold text-on-obsidian hover:bg-obsidian/90 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        Go to Splitr
      </a>
      <p className="mt-6 flex items-center gap-3 text-body-sm text-light-on-surface-muted">
        <a href="/privacy" className={LINK_CLASS}>
          Privacy
        </a>
        <span aria-hidden="true">·</span>
        <a href="/terms" className={LINK_CLASS}>
          Terms
        </a>
      </p>
    </div>
  );
}
