"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { BarCopy, NavItem } from "@/bars";
import { repartirBarra, sumaDelResto } from "@/lib/panel/barra";
import { etiquetaContador, textoContador } from "@/lib/panel/contador";
import { useContadores } from "./contadores";
import { IconoNav } from "./iconos";
import { agruparNav, Contador, tituloGrupo } from "./navegacion";

function esActivo(pathname: string, href: string, raiz: string) {
  return href === raiz ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

const itemBarra =
  "relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1 text-center text-[0.72rem] leading-tight font-semibold text-text-muted transition-colors hover:text-text [&>svg]:box-content [&>svg]:rounded-full [&>svg]:px-3 [&>svg]:py-0.5";
const itemActivo = "text-on-barra [&>svg]:bg-seleccion [&>svg]:text-on-seleccion [&>svg]:ring-2 [&>svg]:ring-on-seleccion";
const etiquetaItem = "line-clamp-2 max-w-full [overflow-wrap:anywhere]";

/**
 * Barra de abajo del panel en el celular (panel-mobile-y-pagos S1): las 4 pestañas principales con su contador y
 * "Más", que abre una hoja con el resto, las preferencias de avisos y Salir. Desde `md` no se dibuja: ahí va la barra lateral.
 */
export function BarraInferior({
  items,
  etiqueta,
  textos,
  salir,
}: {
  /** Pestañas que el miembro puede ver. */
  items: NavItem[];
  etiqueta: string;
  textos: BarCopy["panel"]["mas"];
  /** Preferencias de avisos + Salir (el mismo bloque del pie de la barra lateral). */
  salir?: ReactNode;
}) {
  const pathname = usePathname();
  const delPanel = useContadores();
  const cantidades = delPanel?.cantidades;
  const plantilla = delPanel?.plantilla ?? "{n}";
  // Open only for the page where it was opened: navigating (a link inside the sheet) closes it.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const abierto = abiertoEn === pathname;
  const setAbierto = (v: boolean) => setAbiertoEn(v ? pathname : null);
  const raiz = items[0]?.href ?? "/";
  const { principales, resto } = repartirBarra(items);
  const suma = sumaDelResto(resto, cantidades);
  const masActivo = resto.some((i) => i.disponible && esActivo(pathname, i.href, raiz));

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbiertoEn(null);
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierto]);

  const textoSuma = textoContador(suma);
  return (
    <>
      <nav
        aria-label={etiqueta}
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-accent/40 barra pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_18px_-8px_rgb(0_0_0/0.4)] md:hidden"
      >
        <ul className="grid auto-cols-fr grid-flow-col">
          {principales.map((item) => {
            const activo = esActivo(pathname, item.href, raiz);
            return (
              <li key={item.href} className="min-w-0">
                <Link
                  href={item.href}
                  aria-current={activo ? "page" : undefined}
                  className={`${itemBarra} ${activo ? itemActivo : ""}`}
                >
                  {item.icono && <IconoNav nombre={item.icono} className="size-6" />}
                  <span className={etiquetaItem}>{item.label}</span>
                  <Contador
                    cantidad={cantidades?.[item.href]}
                    plantilla={plantilla}
                    className="absolute top-1 left-1/2 ml-3"
                  />
                </Link>
              </li>
            );
          })}
          {(resto.length > 0 || salir) && (
            <li className="min-w-0">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={abierto}
                onClick={() => setAbierto(true)}
                className={`${itemBarra} w-full ${masActivo ? itemActivo : ""}`}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-6">
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
                <span className={etiquetaItem}>{textos.etiqueta}</span>
                {textoSuma !== null && (
                  <>
                    <span
                      aria-hidden="true"
                      data-contador
                      className="absolute top-1 left-1/2 ml-3 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs leading-none font-bold text-bg ring-2 ring-white/80"
                    >
                      {textoSuma}
                    </span>
                    <span className="sr-only">{etiquetaContador(suma, plantilla)}</span>
                  </>
                )}
              </button>
            </li>
          )}
        </ul>
      </nav>
      {abierto && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={textos.titulo}>
          <button
            type="button"
            tabIndex={-1}
            aria-label={textos.cerrar}
            onClick={() => setAbierto(false)}
            className="absolute inset-0 bg-black/60"
          />
          <div
            className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col gap-3 overflow-y-auto rounded-t-3xl border-t-2 border-accent/40 barra p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-10px_rgb(0_0_0/0.6)]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="rotulo min-w-0 truncate text-on-barra">{textos.titulo}</h2>
              <button
                type="button"
                autoFocus
                onClick={() => setAbierto(false)}
                className="min-h-11 shrink-0 rounded-lg px-3 font-semibold text-text-muted hover:text-text"
              >
                {textos.cerrar}
              </button>
            </div>
            <nav aria-label={`${etiqueta}: ${textos.titulo}`}>
            {agruparNav(resto).map((g) => (
            <Fragment key={g.grupo ?? ""}>
            {g.grupo !== undefined && <h3 className={`${tituloGrupo} not-first:mt-4`}>{g.grupo}</h3>}
            <ul aria-label={g.grupo} className="flex flex-col gap-1">
              {g.items.map((item) => {
                const contenido = (
                  <>
                    {item.icono && <IconoNav nombre={item.icono} className="size-6 shrink-0" />}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
                    <Contador cantidad={cantidades?.[item.href]} plantilla={plantilla} />
                  </>
                );
                const base = "flex min-h-12 items-center gap-3 rounded-lg px-3 font-medium text-text-muted";
                if (!item.disponible) {
                  return (
                    <li key={item.href}>
                      <span aria-disabled="true" className={`${base} cursor-not-allowed opacity-45`}>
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
                      className={`${base} hover:bg-surface/60 hover:text-text ${activo ? "bg-seleccion text-on-seleccion! ring-2 ring-on-seleccion hover:text-on-seleccion! [&>svg]:text-on-seleccion" : ""}`}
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
            {salir && <div className="flex flex-col gap-3 border-t border-ornament/50 pt-4">{salir}</div>}
          </div>
        </div>
      )}
    </>
  );
}
