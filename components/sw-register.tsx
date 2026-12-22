"use client";

import { useEffect } from "react";

/** Registers public/sw.js (assets, the waiter's screens without connection and push) in production builds. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Without a service worker the app still works; it only loses the asset cache.
    });
  }, []);
  return null;
}
