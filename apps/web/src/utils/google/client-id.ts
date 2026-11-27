/** The cookie gtag.js keeps the browser's Google Analytics client ID in */
export const GA_COOKIE_NAME = "_ga";

/**
 * The Google Analytics client ID in a `_ga` cookie's value, which the
 * Measurement Protocol takes as `client_id`. The cookie is
 * `GA1.<domain depth>.<random number>.<first visit timestamp>`, and the client
 * ID is its last two parts, `<random number>.<first visit timestamp>`.
 */
export function parseGAClientId(cookie: string | undefined): string | null {
  if (!cookie) {
    return null;
  }
  const parts = cookie.split(".");
  if (parts.length !== 4 || !/^GA\d+$/.test(parts[0])) {
    return null;
  }
  const [random, timestamp] = parts.slice(2);
  if (!/^\d+$/.test(random) || !/^\d+$/.test(timestamp)) {
    return null;
  }
  return `${random}.${timestamp}`;
}
