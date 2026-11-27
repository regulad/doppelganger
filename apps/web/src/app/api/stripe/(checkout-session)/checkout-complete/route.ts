import { BASE_ORIGIN } from "%/constants.ts";
import { getPrisma } from "%/database/prisma.ts";
import { getCheckoutPurchase, Purchase } from "@/utils/google/purchase.ts";
import { encodeGAEventParams } from "@/utils/google/query-events.ts";
import createStripeClient from "@/utils/stripe/server.ts";
import { syncSubscription } from "@/utils/stripe/sync.ts";
import { createClient } from "@/utils/supabase/server.ts";
import { getQueryForToast } from "@/utils/toast-utils.ts";
import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Where Stripe Checkout sends a customer after they subscribe. It saves the
 * new subscription before showing their devices, so the new plan is there
 * even if the webhook hasn't arrived yet, and has the browser report the
 * purchase to Google Analytics.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const sessionId = req.nextUrl.searchParams.get("session_id");

  let purchase: Purchase | null = null;
  if (sessionId) {
    try {
      purchase = await completeCheckoutSession(sessionId);
    } catch (error) {
      // the webhook, or the cron's reconciliation, saves it anyway
      console.error("Couldn't sync a completed checkout:", error);
      Sentry.captureException(error);
    }
  }

  const toastQuery = getQueryForToast({
    title: "Success",
    description:
      "Your subscription was successful! Welcome to Doppelganger Premium!",
  });
  const gaEventQuery = purchase
    ? `&${encodeGAEventParams({ name: "purchase", params: purchase })}`
    : "";

  return NextResponse.redirect(
    new URL(`/devices${toastQuery}${gaEventQuery}`, BASE_ORIGIN),
  );
}

/**
 * Saves the subscription the signed-in user's own checkout session made, and
 * returns its purchase if it was paid. Another user's session, or no session
 * at all, gives null.
 */
async function completeCheckoutSession(
  sessionId: string,
): Promise<Purchase | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return null;
  }

  const stripeCustomer = await getPrisma().stripeCustomer.findUnique({
    where: { supabaseUserId: user.id },
  });
  if (!stripeCustomer) {
    return null;
  }

  const stripe = await createStripeClient();
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  // only the signed-in user's own checkout
  const sessionCustomer =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;
  if (sessionCustomer !== stripeCustomer.stripeCustomerId) {
    return null;
  }

  const purchase = getCheckoutPurchase(session);

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;
  if (subscriptionId) {
    try {
      await syncSubscription(stripe, subscriptionId);
    } catch (error) {
      // the webhook, or the cron's reconciliation, saves it anyway; the
      // purchase still happened
      console.error("Couldn't sync a completed checkout:", error);
      Sentry.captureException(error);
    }
  }

  return purchase;
}
