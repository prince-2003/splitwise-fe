/**
 * Version stamps of the legal documents. Kept apart from legalContent.ts
 * (the full text, only loaded by the lazy legal chunk) so the store/API can
 * import them without pulling the legal text into the main bundle.
 *
 * Bump both whenever either document changes in substance.
 */

export const LEGAL_VERSION = "2026-12-23";
export const LEGAL_LAST_UPDATED = "23 December 2026";
