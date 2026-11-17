import type { Icono } from "@/bars";

/** Flat line pictograms in the spirit of the kraft placemats in docs/inspo. */
const PATHS: Record<Icono, string> = {
  // Clay pot with steam: what is cooking today.
  olla: "M5 11h14l-1.2 7.2A2 2 0 0 1 15.8 20H8.2a2 2 0 0 1-2-1.8zM4 11h16M9 7c0-1 1-1 1-2s-1-1-1-2M13 7c0-1 1-1 1-2s-1-1-1-2",
  // Folded menu card.
  carta: "M6 3h12v18H6zM9 7h6M9 10h6M9 13h4M6 17h12",
  // Table with two chairs.
  mesa: "M3 9h18M6 9v10M18 9v10M3 13h3M18 13h3M9 9v3h6V9",
  // Hand bell: order.
  pedir: "M4 18h16M6 18a6 6 0 0 1 12 0M12 9V7M10 7h4",
  // Person.
  cuenta: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0",
};

export function IconoNav({ nombre, className }: { nombre: Icono; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[nombre]} />
    </svg>
  );
}
