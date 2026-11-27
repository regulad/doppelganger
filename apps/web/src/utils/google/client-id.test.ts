import { parseGAClientId } from "./client-id";

describe("parseGAClientId", () => {
  it("takes the client ID from a _ga cookie", () => {
    expect(parseGAClientId("GA1.1.1234567890.1764201600")).toBe(
      "1234567890.1764201600",
    );
  });

  it("takes it whatever the cookie's domain depth", () => {
    expect(parseGAClientId("GA1.2.987654321.1700000000")).toBe(
      "987654321.1700000000",
    );
  });

  it.each([
    undefined,
    "",
    "1234567890.1764201600",
    "GA1.1.1234567890",
    "GA1.1.abc.1764201600",
    "GS2.1.s1764201600$o1$g0",
    "GA1.1.1234567890.1764201600.extra",
  ])("rejects %p", (cookie) => {
    expect(parseGAClientId(cookie)).toBeNull();
  });
});
