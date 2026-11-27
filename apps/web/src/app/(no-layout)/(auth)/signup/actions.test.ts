/**
 * @jest-environment node
 */

const signUp = jest.fn();
const redirect = jest.fn();

jest.mock("@/utils/supabase/server.ts", () => ({
  createClient: async () => ({ auth: { signUp } }),
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => redirect(...args),
}));

import { signup } from "./actions";

function form(): FormData {
  const data = new FormData();
  data.set("email", "new@example.com");
  data.set("password", "Passw0rd");
  data.set("password2", "Passw0rd");
  data.set("terms", "on");
  return data;
}

function redirectQuery(): URLSearchParams {
  expect(redirect).toHaveBeenCalledTimes(1);
  return new URL(redirect.mock.calls[0][0], "https://doppelgangerhq.com")
    .searchParams;
}

beforeEach(() => {
  signUp.mockReset();
  redirect.mockReset();
});

describe("signing up with an email address", () => {
  it("has the browser report the sign-up to Google Analytics", async () => {
    signUp.mockResolvedValue({
      data: { user: { id: "user1", identities: [{ id: "identity1" }] } },
      error: null,
    });

    await signup({}, form());

    const query = redirectQuery();
    expect(query.get("toastTitle")).toBe("Signup Successful");
    expect(query.get("ga_event")).toBe("sign_up");
    expect(query.get("method")).toBe("email");
  });

  it("reports no sign-up for an address that already has an account", async () => {
    signUp.mockResolvedValue({
      data: { user: { id: "user1", identities: [] } },
      error: null,
    });

    await signup({}, form());

    const query = redirectQuery();
    expect(query.get("toastTitle")).toBe("Signup Successful");
    expect(query.has("ga_event")).toBe(false);
  });
});
