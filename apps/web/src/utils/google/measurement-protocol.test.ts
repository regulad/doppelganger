/**
 * @jest-environment node
 */

const findUnique = jest.fn();
const captureException = jest.fn();

jest.mock("%/database/prisma.ts", () => ({
  getPrisma: () => ({ stripeCustomer: { findUnique } }),
}));
jest.mock("@sentry/nextjs", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));

import type Stripe from "stripe";
import { reportCheckoutPurchase } from "./measurement-protocol";

const COMPLETED_SESSION = {
  id: "cs_1",
  customer: "cus_1",
  status: "complete",
  payment_status: "paid",
  amount_total: 1299,
  currency: "usd",
  metadata: { ga_client_id: "1234567890.1764201600", plan: "PLUS" },
} as unknown as Stripe.Checkout.Session;

const env = process.env;
const realFetch = global.fetch;
const fetchMock = jest.fn();

beforeEach(() => {
  process.env = {
    ...env,
    NEXT_PUBLIC_GA_TAG: "G-TEST",
    GA_MEASUREMENT_PROTOCOL_SECRET: "secret",
  };
  jest.spyOn(console, "error").mockImplementation(() => {});
  global.fetch = fetchMock as unknown as typeof fetch;
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 204 });
  findUnique.mockReset();
  findUnique.mockResolvedValue({
    stripeCustomerId: "cus_1",
    supabaseUserId: "user1",
  });
  captureException.mockReset();
});

afterEach(() => {
  process.env = env;
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

describe("reporting a purchase through the Measurement Protocol", () => {
  it("sends the completed checkout's purchase as the browser and the user", async () => {
    await reportCheckoutPurchase(COMPLETED_SESSION);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    const sentTo = new URL(url);
    expect(sentTo.origin + sentTo.pathname).toBe(
      "https://www.google-analytics.com/mp/collect",
    );
    expect(sentTo.searchParams.get("measurement_id")).toBe("G-TEST");
    expect(sentTo.searchParams.get("api_secret")).toBe("secret");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      client_id: "1234567890.1764201600",
      user_id: "user1",
      events: [
        {
          name: "purchase",
          params: {
            transaction_id: "cs_1",
            value: 12.99,
            currency: "USD",
            items: [{ item_name: "PLUS", price: 12.99, quantity: 1 }],
          },
        },
      ],
    });
  });

  it("sends nothing without the API secret", async () => {
    delete process.env.GA_MEASUREMENT_PROTOCOL_SECRET;

    await reportCheckoutPurchase(COMPLETED_SESSION);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("sends nothing without the browser's client ID", async () => {
    await reportCheckoutPurchase({
      ...COMPLETED_SESSION,
      metadata: { plan: "PLUS" },
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves another product's checkout alone", async () => {
    findUnique.mockResolvedValue(null);

    await reportCheckoutPurchase(COMPLETED_SESSION);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing for an unpaid checkout", async () => {
    await reportCheckoutPurchase({
      ...COMPLETED_SESSION,
      payment_status: "unpaid",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a failed request instead of throwing", async () => {
    fetchMock.mockRejectedValue(new Error("timed out"));

    await expect(
      reportCheckoutPurchase(COMPLETED_SESSION),
    ).resolves.toBeUndefined();

    expect(captureException).toHaveBeenCalled();
  });

  it("reports an error status instead of throwing", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    });

    await reportCheckoutPurchase(COMPLETED_SESSION);

    expect(captureException).toHaveBeenCalled();
  });
});
