"use client";

import { useEffect } from "react";
import { climaAutomatico, type ClimaConfig } from "@/lib/clima";

const MINUTO = 60_000;

/**
 * No UI. The pre-paint script sets the clima on load; this keeps it in sync
 * while the page stays open, so it switches by itself at the configured hour.
 */
export function ClimaAuto({ config }: { config: ClimaConfig }) {
  useEffect(() => {
    const aplicar = () => document.documentElement.setAttribute("data-clima", climaAutomatico(new Date(), config));
    const timer = window.setInterval(aplicar, MINUTO);
    return () => window.clearInterval(timer);
  }, [config]);
  return null;
}
