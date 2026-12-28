import type { Icono } from "@/bars";

/** Flat line pictograms (24px grid, 1.8 stroke) for the diner bar and the staff sidebar. */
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
  // House: today's summary.
  inicio: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
  // Floor plan of tables.
  salon: "M4 4h16v16H4zM8 8h3v3H8zM13 13h3v3h-3zM13 8h3v3h-3z",
  // Ticket with lines: orders.
  pedidos: "M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3",
  // Card: payments.
  pagos: "M3 6h18v12H3zM3 10h18M7 15h4",
  // Calendar.
  reservas: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3",
  // Cash drawer.
  caja: "M3 11h18v9H3zM6 11V5h12v6M9 8h6M10 15h4",
  // QR squares.
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2",
  // Tag.
  promos: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  // Star.
  puntos: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  // Two people.
  clientes: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6",
  // Box.
  stock: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  // Bar chart.
  reportes: "M4 20h16M7 16v-5M12 16V6M17 16v-8",
  // Person with plus.
  usuarios: "M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 21a7 7 0 0 1 14 0M19 8v6M16 11h6",
  // Shield with check.
  roles: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  // Magnifier over a page.
  auditoria: "M5 3h10l4 4v6M5 3v18h7M15 3v4h4M17 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.2 19.2L21 21",
  // Speech bubble with lines.
  opiniones: "M4 4h16v12h-9l-5 4v-4H4zM8 8h8M8 12h5",
  // Sliders.
  configuracion: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",
  // Bell.
  llamados: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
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
