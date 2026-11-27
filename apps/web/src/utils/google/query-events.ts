/**
 * Google Analytics events that a server-side redirect hands to the browser
 * through the query string. The server knows that a sign-up or a purchase
 * happened, but only the browser's gtag.js can send the event with the
 * visitor's session, so the redirect carries `ga_event` and the event's
 * parameters, and `GAQueryEvents` sends it and strips them from the URL.
 *
 * Only these two events are accepted, so a crafted link can't send anything
 * else in a visitor's name.
 */

export const GA_EVENT_PARAM = "ga_event";

export type QueryGAEvent =
  | { name: "sign_up"; params: { method: string } }
  | {
      name: "purchase";
      params: { transaction_id: string; value: number; currency: string };
    };

/** Every query parameter a `QueryGAEvent` may use, `ga_event` included */
export const GA_EVENT_QUERY_KEYS = [
  GA_EVENT_PARAM,
  "method",
  "transaction_id",
  "value",
  "currency",
] as const;

/** The event as query parameters, without a leading `?` or `&` */
export function encodeGAEventParams(event: QueryGAEvent): string {
  const params = new URLSearchParams({ [GA_EVENT_PARAM]: event.name });
  for (const [key, value] of Object.entries(event.params)) {
    params.set(key, String(value));
  }
  return params.toString();
}

/** The event the query names, or null if it names none or an invalid one */
export function decodeGAEventParams(
  params: URLSearchParams,
): QueryGAEvent | null {
  switch (params.get(GA_EVENT_PARAM)) {
    case "sign_up": {
      const method = params.get("method");
      return method ? { name: "sign_up", params: { method } } : null;
    }
    case "purchase": {
      const transaction_id = params.get("transaction_id");
      const value = Number(params.get("value"));
      const currency = params.get("currency");
      if (
        !transaction_id ||
        !params.has("value") ||
        !Number.isFinite(value) ||
        !currency
      ) {
        return null;
      }
      return { name: "purchase", params: { transaction_id, value, currency } };
    }
    default:
      return null;
  }
}
