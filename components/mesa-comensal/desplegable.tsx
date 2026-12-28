import type { ReactNode } from "react";

/** The arrow of anything that opens in place: down when closed, up when open. */
export function Flecha({ abierta, className = "" }: { abierta?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`size-5 shrink-0 transition-transform ${abierta ? "rotate-180" : ""} ${className}`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** «Mi mesa»: a section that starts closed: one line with its title and a short detail. Native <details>. */
export function Desplegable({ titulo, detalle, children }: { titulo: string; detalle?: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-rule">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{titulo}</span>
          {detalle && <span className="line-clamp-2 text-sm text-text-muted">{detalle}</span>}
        </span>
        <Flecha className="group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-5 px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}
