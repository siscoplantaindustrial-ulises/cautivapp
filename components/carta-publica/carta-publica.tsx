"use client";

import { useQuery } from "convex/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TextosCartaPublica } from "@/bars/types";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { Guarda } from "@/components/guarda";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import { categoriaActiva } from "@/lib/carta/categoria-activa";
import { AvisoDesactualizada, SinConexion } from "./sin-conexion";
import { TarjetaProducto, type TextosTarjeta } from "./tarjeta-producto";

/**
 * S2: the public carta with a quick jump by category. RF2: `useQuery` keeps it live, so a
 * price or availability change shows up without reloading. The screen title is a `Portada`
 * band that the page renders above this component.
 */
export function CartaPublica({
  t,
  tarjeta,
  vacio,
  base,
  pie,
  conAgregar,
}: {
  t: TextosCartaPublica;
  tarjeta: TextosTarjeta;
  vacio: { titulo: string; texto: string };
  /** Where each product links to; the QR carta uses the default. */
  base?: string;
  /** Extra content after the categories (the take away tab puts its cart shortcut here). */
  pie?: ReactNode;
  /** Show the round "+" on each available row (take away). */
  conAgregar?: boolean;
}) {
  const categorias = useQuery(api.cartaPublica.carta, {});
  const sinConexion = useAvisoConexion();
  const [elegida, setElegida] = useState<string | null>(null);
  const barra = useRef<HTMLElement>(null);
  const ids = categorias?.map((c) => c._id).join(",") ?? "";

  // The pills follow the scroll: the active one is the category under the sticky bar.
  useEffect(() => {
    if (!ids) return;
    const lista = ids.split(",");
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      const linea = (barra.current?.getBoundingClientRect().bottom ?? 0) + 8;
      const tops = lista.map(
        (id) => document.getElementById(`categoria-${id}`)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
      );
      const raiz = document.documentElement;
      const alFinal = window.scrollY > 0 && window.innerHeight + window.scrollY >= raiz.scrollHeight - 2;
      const i = categoriaActiva(tops, linea, alFinal);
      if (i !== null) setElegida(lista[i]);
    };
    const alMover = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir);
    };
    medir();
    window.addEventListener("scroll", alMover, { passive: true });
    window.addEventListener("resize", alMover);
    return () => {
      window.removeEventListener("scroll", alMover);
      window.removeEventListener("resize", alMover);
      if (cuadro) cancelAnimationFrame(cuadro);
    };
  }, [ids]);

  // Keep the active pill visible inside the horizontally scrolling bar.
  useEffect(() => {
    if (!elegida) return;
    const pildora = barra.current?.querySelector<HTMLElement>(`[data-categoria="${elegida}"]`);
    const lista = pildora?.closest("ul");
    if (!pildora || !lista) return;
    const izquierda = pildora.offsetLeft - lista.offsetLeft;
    if (izquierda < lista.scrollLeft || izquierda + pildora.offsetWidth > lista.scrollLeft + lista.clientWidth) {
      lista.scrollTo({ left: izquierda - 16 });
    }
  }, [elegida]);

  if (categorias === undefined) {
    return sinConexion ? <SinConexion t={t.sinConexion} /> : <p className="text-text-muted">{t.cargando}</p>;
  }
  if (categorias.length === 0) return <Vacio {...vacio} />;

  return (
    <div className="flex flex-col gap-4">
      {sinConexion && <AvisoDesactualizada texto={t.desactualizada} />}
      <nav
        ref={barra}
        aria-label={t.categorias}
        className="sticky top-0 z-10 -mx-4 border-b border-rule/60 bg-bg/95 px-4 py-2 backdrop-blur"
      >
        <ul className="flex gap-2 overflow-x-auto py-1 lg:flex-wrap">
          {categorias.map((c) => {
            const activa = (elegida ?? categorias[0]._id) === c._id;
            return (
              <li key={c._id} className="shrink-0">
                <a
                  href={`#categoria-${c._id}`}
                  data-categoria={c._id}
                  aria-current={activa ? "true" : undefined}
                  onClick={() => setElegida(c._id)}
                  className={`flex min-h-11 items-center rounded-full border px-5 font-sans font-semibold transition ${
                    activa
                      ? "border-on-seleccion bg-seleccion text-on-seleccion shadow-md"
                      : "border-rule bg-surface text-text hover:border-primary"
                  }`}
                >
                  {c.nombre}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      {categorias.map((c, i) => (
        <section
          key={c._id}
          id={`categoria-${c._id}`}
          aria-labelledby={`titulo-${c._id}`}
          className="flex scroll-mt-20 flex-col gap-2 lg:scroll-mt-36"
        >
          {i > 0 && <Guarda className="mb-4" />}
          <h2 id={`titulo-${c._id}`} className="cartel text-3xl">
            {c.nombre}
          </h2>
          <ul className="flex flex-col lg:grid lg:grid-cols-2 lg:gap-x-4 xl:grid-cols-3">
            {c.productos.map((p) => (
              <TarjetaProducto key={p._id} producto={p} t={tarjeta} base={base} conAgregar={conAgregar} />
            ))}
          </ul>
        </section>
      ))}
      {pie}
    </div>
  );
}
