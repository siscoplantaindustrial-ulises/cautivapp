"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The diner header logo is left out on Hoy (`/`): its hero already shows the bar name. */
export function SinEncabezadoEnHoy({ children }: { children: ReactNode }) {
  return usePathname() === "/" ? null : children;
}
