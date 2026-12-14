"use client";

import { useEffect } from "react";

/**
 * Sends `trial_click` to Tag Manager when a free-trial button (`data-track="trial"`, see ButtonLink) is clicked. The trial
 * buttons and "Log in" both lead into Caterly (the trial ones open on sign-up, #178), so without this Analytics cannot tell a new trial from a
 * customer logging in. It counts clicks only: real sign-ups are in Caterly. Like whatsapp_click, it reaches Google only once
 * Tag Manager is loaded and the visitor's consent allows it.
 */
export function TrialClickTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[data-track="trial"]');
      if (!link) return;
      ((window as Window & { dataLayer?: unknown[] }).dataLayer ??= []).push({ event: "trial_click", page: window.location.pathname, link_text: link.textContent?.trim() ?? "" });
    };
    // Capture phase: runs before the link's own navigation starts.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
