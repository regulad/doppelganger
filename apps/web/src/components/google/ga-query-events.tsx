"use client";

import {
  decodeGAEventParams,
  GA_EVENT_PARAM,
  GA_EVENT_QUERY_KEYS,
} from "@/utils/google/query-events.ts";
import { sendGAEvent } from "@next/third-parties/google";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/**
 * Sends the Google Analytics event a server-side redirect put in the query
 * string (see `@/utils/google/query-events.ts`), then removes its parameters
 * from the URL. Render it after `<GoogleAnalytics>`, whose script creates the
 * dataLayer, and only where that is rendered.
 */
export default function GAQueryEvents() {
  const searchParams = useSearchParams();

  useEffect(() => {
    // The live URL rather than searchParams: the Toaster removes its own
    // parameters from it too, and whichever runs second must keep the
    // other's removal.
    const params = new URLSearchParams(window.location.search);
    if (!params.has(GA_EVENT_PARAM)) {
      return;
    }

    const event = decodeGAEventParams(params);
    if (event) {
      sendGAEvent("event", event.name, event.params);
    }

    for (const key of GA_EVENT_QUERY_KEYS) {
      params.delete(key);
    }
    const query = params.toString();
    // Next.js keeps useSearchParams in step with history.replaceState, and
    // unlike router.replace it changes the URL at once, so it can't race the
    // Toaster's own replaceState
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );
  }, [searchParams]);

  return null;
}
