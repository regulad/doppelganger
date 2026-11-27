import { createClient } from "@/utils/supabase/client.ts";
import { sendGAEvent } from "@next/third-parties/google";
import { User } from "@supabase/supabase-js";
import { useEffect } from "react";

// An account this young at sign-in was created by that sign-in. Google's
// One Tap and OAuth create the account at its first sign-in; an email
// account's first sign-in comes after its email is confirmed, so it is older
// than this, and its sign-up was already counted by the signup action.
const NEW_ACCOUNT_MAX_AGE_MS = 60_000;

// Remembers the accounts whose sign-up this browser has sent, so a second
// SIGNED_IN within the minute (another tab, a refocus) doesn't count it again
const SIGN_UP_SENT_KEY_PREFIX = "ga_sign_up_sent:";

/*
 * sendGAEvent pushes its arguments onto the dataLayer as one gtag command, so
 * it takes gtag's arguments: ("event", name, params) or ("set", fields).
 */
export function useSupabaseGoogleAnalytics() {
  const supabaseClient = createClient();

  useEffect(() => {
    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session?.user) {
        const signInMethod = getSignInMethod(session.user);

        // Send user ID to Google Analytics
        sendGAEvent("set", { user_id: session.user.id });

        if (
          signInMethod !== "email" &&
          isNewAccount(session.user) &&
          markSignUpSent(session.user)
        ) {
          sendGAEvent("event", "sign_up", { method: signInMethod });
        }

        // Log sign-in event with method
        sendGAEvent("event", "login", { method: signInMethod });
      } else if (event === "SIGNED_OUT") {
        // Clear user ID from Google Analytics
        sendGAEvent("set", { user_id: null });

        // Log sign-out event
        sendGAEvent("event", "logout", { method: "Supabase" });
      }
    });

    // Cleanup subscription on unmount
    return () => subscription.unsubscribe();
  }, [supabaseClient]);
}

function isNewAccount(user: User): boolean {
  const createdAt = Date.parse(user.created_at);
  return (
    Number.isFinite(createdAt) &&
    Date.now() - createdAt <= NEW_ACCOUNT_MAX_AGE_MS
  );
}

/** False if this browser already sent the account's sign-up */
function markSignUpSent(user: User): boolean {
  const key = `${SIGN_UP_SENT_KEY_PREFIX}${user.id}`;
  try {
    if (localStorage.getItem(key)) {
      return false;
    }
    localStorage.setItem(key, "1");
  } catch {
    // storage blocked: send it anyway
  }
  return true;
}

function getSignInMethod(user: User) {
  if (user.app_metadata.provider) {
    // OAuth sign-in
    return user.app_metadata.provider;
  } else if (user.email) {
    // Email sign-in
    return "email";
  } else if (user.phone) {
    // Phone sign-in
    return "phone";
  } else {
    // Fallback for any other methods
    return "other";
  }
}
