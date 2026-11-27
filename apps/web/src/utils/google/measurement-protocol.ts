import { getPrisma } from "%/database/prisma.ts";
import { getCheckoutPurchase, Purchase } from "@/utils/google/purchase.ts";
import * as Sentry from "@sentry/nextjs";
import "server-only";
import type Stripe from "stripe";

// https://developers.google.com/analytics/devguides/collection/protocol/ga4/sending-events
const MEASUREMENT_PROTOCOL_URL = "https://www.google-analytics.com/mp/collect";
// The webhook waits for the event, and Stripe gives a delivery 10 seconds
const MEASUREMENT_PROTOCOL_TIMEOUT_MS = 5_000;

/** The Checkout session metadata key holding the browser's GA client ID */
export const GA_CLIENT_ID_METADATA_KEY = "ga_client_id";
/** The Checkout session metadata key holding the plan bought */
export const PLAN_METADATA_KEY = "plan";

export interface MeasurementProtocolPayload {
  client_id: string;
  user_id?: string;
  events: { name: string; params: Record<string, unknown> }[];
}

export function buildPurchasePayload({
  clientId,
  userId,
  purchase,
  itemName,
}: {
  clientId: string;
  userId?: string;
  purchase: Purchase;
  itemName?: string;
}): MeasurementProtocolPayload {
  return {
    client_id: clientId,
    ...(userId ? { user_id: userId } : {}),
    events: [
      {
        name: "purchase",
        params: {
          ...purchase,
          items: [
            {
              ...(itemName ? { item_name: itemName } : {}),
              price: purchase.value,
              quantity: 1,
            },
          ],
        },
      },
    ],
  };
}

function getCredentials(): { measurementId: string; apiSecret: string } | null {
  const measurementId = process.env.NEXT_PUBLIC_GA_TAG;
  // Server-only: it lets anyone send events to the property
  const apiSecret = process.env.GA_MEASUREMENT_PROTOCOL_SECRET;
  return measurementId && apiSecret ? { measurementId, apiSecret } : null;
}

/**
 * Sends events to Google Analytics through the Measurement Protocol. Does
 * nothing unless both the measurement ID and the API secret are set, and never
 * throws: a failure is reported to Sentry.
 */
export async function sendMeasurementProtocolEvents(
  payload: MeasurementProtocolPayload,
): Promise<void> {
  const credentials = getCredentials();
  if (!credentials) {
    return;
  }
  const url = new URL(MEASUREMENT_PROTOCOL_URL);
  url.searchParams.set("measurement_id", credentials.measurementId);
  url.searchParams.set("api_secret", credentials.apiSecret);

  try {
    const res = await fetch(url, {
      method: "POST",
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(MEASUREMENT_PROTOCOL_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(
        `The Measurement Protocol answered ${res.status} ${res.statusText}`,
      );
    }
  } catch (error) {
    console.error("Couldn't send events to Google Analytics:", error);
    Sentry.captureException(error);
  }
}

/**
 * Reports a completed Checkout session's purchase to Google Analytics from
 * the server, so it is counted even if the browser never returns to
 * checkout-complete. Never throws.
 */
export async function reportCheckoutPurchase(
  session: Stripe.Checkout.Session,
): Promise<void> {
  try {
    if (!getCredentials()) {
      return;
    }
    const purchase = getCheckoutPurchase(session);
    if (!purchase) {
      return;
    }

    // The Stripe account is shared with the rest of regulad.xyz: only a
    // customer Doppelganger created is Doppelganger's
    const customerId =
      typeof session.customer === "string"
        ? session.customer
        : session.customer?.id;
    if (!customerId) {
      return;
    }
    const stripeCustomer = await getPrisma().stripeCustomer.findUnique({
      where: { stripeCustomerId: customerId },
    });
    if (!stripeCustomer) {
      return;
    }

    // The Measurement Protocol requires the browser's client ID. A made-up
    // one would count the purchase as a visitor of its own, detached from
    // the session that led to it, so without the `_ga` cookie (blocked, or
    // a checkout started before the ID was recorded) only the browser's own
    // event on its return counts the purchase.
    const clientId = session.metadata?.[GA_CLIENT_ID_METADATA_KEY];
    if (!clientId) {
      return;
    }

    await sendMeasurementProtocolEvents(
      buildPurchasePayload({
        clientId,
        userId: stripeCustomer.supabaseUserId,
        purchase,
        itemName: session.metadata?.[PLAN_METADATA_KEY],
      }),
    );
  } catch (error) {
    console.error("Couldn't report a purchase to Google Analytics:", error);
    Sentry.captureException(error);
  }
}
