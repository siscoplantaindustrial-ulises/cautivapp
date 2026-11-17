"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/bars";
import { IconoNav } from "./iconos";

type Variante = "inferior" | "pestanas" | "lateral";

const estilos: Record<Variante, { lista: string; item: string; activo: string }> = {
  // Diner bottom bar: big targets, icon over label.
  inferior: {
    lista: "grid grid-cols-5",
    item: "flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 text-[0.8rem] font-semibold text-text-muted",
    activo: "text-primary",
  },
  // Staff tabs under the header.
  pestanas: {
    lista: "flex gap-1 overflow-x-auto",
    item: "flex min-h-12 shrink-0 items-center border-b-3 border-transparent px-4 font-semibold text-text-muted",
    activo: "border-primary text-text",
  },
  // Owner panel sidebar: dense and plain.
  lateral: {
    lista: "flex gap-1 overflow-x-auto md:flex-col md:overflow-visible",
    item: "flex min-h-12 shrink-0 items-center rounded-md px-3 font-medium text-text-muted",
    activo: "bg-surface text-text",
  },
};

function esActivo(pathname: string, href: string, raiz: string) {
  return href === raiz ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function Navegacion({ items, variante, etiqueta }: { items: NavItem[]; variante: Variante; etiqueta: string }) {
  const pathname = usePathname();
  const raiz = items[0]?.href ?? "/";
  const e = estilos[variante];

  return (
    <nav aria-label={etiqueta}>
      <ul className={e.lista}>
        {items.map((item) => {
          const contenido = (
            <>
              {item.icono && <IconoNav nombre={item.icono} className="size-7" />}
              <span>{item.label}</span>
            </>
          );
          if (!item.disponible) {
            return (
              <li key={item.href}>
                <span aria-disabled="true" className={`${e.item} cursor-not-allowed opacity-45`}>
                  {contenido}
                </span>
              </li>
            );
          }
          const activo = esActivo(pathname, item.href, raiz);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={activo ? "page" : undefined}
                className={`${e.item} transition-colors hover:text-text ${activo ? e.activo : ""}`}
              >
                {contenido}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
