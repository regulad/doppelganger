import { decodeGAEventParams, encodeGAEventParams } from "./query-events";

describe("Google Analytics events in the query string", () => {
  it("round-trips a sign-up", () => {
    const query = encodeGAEventParams({
      name: "sign_up",
      params: { method: "email" },
    });
    expect(query).toBe("ga_event=sign_up&method=email");
    expect(decodeGAEventParams(new URLSearchParams(query))).toEqual({
      name: "sign_up",
      params: { method: "email" },
    });
  });

  it("round-trips a purchase", () => {
    const event = {
      name: "purchase" as const,
      params: { transaction_id: "cs_1", value: 12.99, currency: "USD" },
    };
    expect(
      decodeGAEventParams(new URLSearchParams(encodeGAEventParams(event))),
    ).toEqual(event);
  });

  it.each([
    "",
    "ga_event=login&method=email",
    "ga_event=sign_up",
    "ga_event=purchase&transaction_id=cs_1&currency=USD",
    "ga_event=purchase&transaction_id=cs_1&value=lots&currency=USD",
  ])("rejects %p", (query) => {
    expect(decodeGAEventParams(new URLSearchParams(query))).toBeNull();
  });
});
