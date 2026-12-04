/**
 * Decide whether a `next` redirect target is safe to send a visitor to.
 *
 * Only same-origin absolute paths are allowed. Protocol-relative (`//evil.com`),
 * backslash tricks (`/\evil.com`), absolute URLs, and control characters are
 * rejected — the last because CR/LF and tab can be decoded downstream into a
 * protocol-relative form and become an open redirect.
 */
export function isSafeInternalPath(next: string): boolean {
  if (!next || !next.startsWith("/")) {
    return false;
  }
  if (next.startsWith("//") || next.startsWith("/\\")) {
    return false;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(next)) {
    return false;
  }
  if (/%09|%0a|%0d/i.test(next)) {
    return false;
  }
  return true;
}
