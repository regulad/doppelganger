import type Stripe from "stripe";

/** A Google Analytics `purchase` event's own parameters */
export interface Purchase {
  transaction_id: string;
  value: number;
  currency: string;
}

/**
 * The purchase a completed, paid Checkout session made, or null for one that
 * isn't. The browser's event and the server's Measurement Protocol event both
 * use the session's ID as the transaction ID, so Google Analytics counts the
 * purchase once.
 */
export function getCheckoutPurchase(
  session: Stripe.Checkout.Session,
): Purchase | null {
  if (
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    session.amount_total == null ||
    !session.currency
  ) {
    return null;
  }
  return {
    transaction_id: session.id,
    // Stripe counts in the currency's smallest unit. Doppelganger sells in
    // USD, which has two decimal places.
    value: session.amount_total / 100,
    currency: session.currency.toUpperCase(),
  };
}
