"use client";

import { useEffect } from "react";

/**
 * Marks <html data-hydrated> once React has attached handlers. Used by E2E
 * tests to avoid interacting before hydration (typed input before hydration
 * is ignored by React's value tracking). No visual or behavioural effect.
 */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  return null;
}
