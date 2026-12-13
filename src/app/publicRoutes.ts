export type PublicRoute = "privacy" | "terms" | "notFound";

/**
 * Maps a URL pathname to a public (signed-out, app-shell-free) page.
 * Returns null for the normal app (`/` and `/index.html`); every other path
 * that is not a known public page is a 404.
 */
export function resolvePublicRoute(pathname: string): PublicRoute | null {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  switch (path) {
    case "":
    case "/index.html":
      return null;
    case "/privacy":
      return "privacy";
    case "/terms":
      return "terms";
    default:
      return "notFound";
  }
}
