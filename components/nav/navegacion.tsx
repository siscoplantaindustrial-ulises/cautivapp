"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import type { NavItem } from "@/bars";
import { navegarSinRed } from "@/lib/sin-conexion/rutas";
import { etiquetaContador, textoContador } from "@/lib/panel/contador";
import { useContadores } from "./contadores";
import { IconoNav } from "./iconos";

type Variante = "inferior" | "superior" | "pestanas" | "lateral";

const estilos: Record<Variante, { lista: string; item: string; activo: string }> = {
  // Diner bottom bar: big targets, icon over label; the active icon sits in a selected pill. Six sections on a narrow phone:
  // each column is as wide as its one-line label, so no label wraps and every icon stays at the same height.
  inferior: {
    lista: "grid grid-flow-col auto-cols-auto justify-between px-1",
    item: "group flex min-h-16 flex-col items-center justify-center gap-0.5 text-[clamp(0.625rem,3vw,0.72rem)] font-semibold whitespace-nowrap text-text-muted [&>svg]:rounded-full [&>svg]:px-3 [&>svg]:py-0.5 [&>svg]:box-content max-[359px]:[&>svg]:px-1.5 [&>svg]:transition-colors",
    activo: "text-text [&>svg]:bg-seleccion [&>svg]:text-on-seleccion [&>svg]:ring-2 [&>svg]:ring-on-seleccion",
  },
  // Diner top nav (computer): the same sections as text links in the header.
  superior: {
    lista: "flex items-center justify-center gap-1",
    item: "flex min-h-11 items-center gap-2 rounded-full px-3.5 font-semibold whitespace-nowrap text-text-muted xl:px-4 [&>svg]:hidden xl:[&>svg]:block xl:[&>svg]:size-5",
    activo: "bg-seleccion text-on-seleccion! hover:text-on-seleccion!",
  },
  // Staff pill tabs under the header (selected: seleccion fill with an outline).
  pestanas: {
    lista: "flex gap-2 overflow-x-auto py-2",
    item: "flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-rule px-4 font-semibold text-text-muted [&>svg]:size-5",
    activo: "border-on-seleccion bg-seleccion text-on-seleccion! shadow-sm hover:text-on-seleccion!",
  },
  // Owner panel sidebar (barra): icon + label, the selected item filled with an outline.
  lateral: {
    lista: "flex gap-1 overflow-x-auto md:flex-col md:overflow-visible",
    item: "flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 text-[0.95rem] whitespace-nowrap font-medium text-text-muted hover:bg-surface/60 [&>svg]:size-5 [&>svg]:shrink-0",
    activo: "bg-seleccion text-on-seleccion! shadow-sm ring-2 ring-on-seleccion hover:text-on-seleccion! [&>svg]:text-on-seleccion",
  },
};

function esActivo(pathname: string, href: string, raiz: string) {
  return href === raiz ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** Círculo con la cantidad a revisar; no dibuja nada para 0. El número visible es decorativo: lo leído es la etiqueta. */
export function Contador({
  cantidad,
  plantilla,
  className = "ml-auto",
}: {
  cantidad: number | undefined;
  plantilla: string;
  className?: string;
}) {
  const texto = textoContador(cantidad);
  if (texto === null || cantidad === undefined) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-contador
        className={`${className} inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-danger px-1 text-xs leading-none font-bold text-bg ring-2 ring-white/80`}
      >
        {texto}
      </span>
      <span className="sr-only">{etiquetaContador(cantidad, plantilla)}</span>
    </>
  );
}

/** The items split by their `grupo`, in order; without groups, a single one with no heading. */
export function agruparNav<T extends NavItem>(items: readonly T[]): { grupo: string | undefined; items: T[] }[] {
  const grupos: { grupo: string | undefined; items: T[] }[] = [];
  for (const item of items) {
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.grupo === item.grupo) ultimo.items.push(item);
    else grupos.push({ grupo: item.grupo, items: [item] });
  }
  return grupos;
}

export const tituloGrupo = "rotulo px-3 pb-1 text-text-muted";

export function Navegacion({
  items,
  variante,
  etiqueta,
  contadores,
  etiquetaContador: plantillaContador,
}: {
  items: NavItem[];
  variante: Variante;
  etiqueta: string;
  /** Cantidad a revisar por href. Sin esto (mozo, cocina, comensal) no hay círculos. */
  contadores?: Readonly<Record<string, number>>;
  /** Plantilla de la etiqueta accesible, con `{n}`. */
  etiquetaContador?: string;
}) {
  const pathname = usePathname();
  const delPanel = useContadores();
  const cantidades = contadores ?? delPanel?.cantidades;
  const plantilla = plantillaContador ?? delPanel?.plantilla ?? "{n}";
  const raiz = items[0]?.href ?? "/";
  const e = estilos[variante];

  return (
    <nav aria-label={etiqueta}>
      {agruparNav(items).map((g) => (
      <Fragment key={g.grupo ?? ""}>
      {g.grupo !== undefined && <h2 className={`${tituloGrupo} not-first:mt-4`}>{g.grupo}</h2>}
      <ul aria-label={g.grupo} className={e.lista}>
        {g.items.map((item) => {
          const contenido = (
            <>
              {item.icono && <IconoNav nombre={item.icono} className="size-6" />}
              <span>{item.label}</span>
              <Contador cantidad={cantidades?.[item.href]} plantilla={plantilla} />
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
                // modo-offline: between the waiter's screens the network is not needed; any other link navigates as usual.
                onNavigate={(evento) => navegarSinRed(item.href, evento)}
                aria-current={activo ? "page" : undefined}
                className={`${e.item} transition-colors hover:text-text ${activo ? e.activo : ""}`}
              >
                {contenido}
              </Link>
            </li>
          );
        })}
      </ul>
      </Fragment>
      ))}
    </nav>
  );
}
