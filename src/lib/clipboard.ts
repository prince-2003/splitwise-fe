/**
 * Safely copies text to the system clipboard, returning false instead of throwing
 * when the Clipboard API is unavailable or permission is denied.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    !text ||
    typeof navigator === "undefined" ||
    !navigator.clipboard?.writeText
  ) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
