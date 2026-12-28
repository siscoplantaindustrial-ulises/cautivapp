"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type ReactNode } from "react";
import type { TextosCartaPublica } from "@/bars/types";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { precioMedia } from "@/convex/_lib/precio";
import { formatearPesos } from "@/lib/carta/dinero";
import { alternarOpcion, opcionesElegidas, reglaGrupo, type Seleccion } from "@/lib/carta/seleccion";
import { AvisoDesactualizada, SinConexion } from "./sin-conexion";
import type { TextosTarjeta } from "./tarjeta-producto";

/**
 * S3: one plato with its variants. R3: the final price comes from the server for the
 * current selection. S13: a sold-out plato shows its options but they cannot be chosen.
 */
export interface AccionPlato {
  plato: NonNullable<FunctionReturnType<typeof api.cartaPublica.plato>>;
  /** Chosen modifier option ids. */
  elegidas: Id<"modifierOptions">[];
  /** Server price for the selection; null while unknown or incomplete. */
  precioUnitario: number | null;
}

export function PlatoPublico({
  productId,
  t,
  tarjeta,
  volverA = "/carta",
  accion,
}: {
  productId: string;
  t: TextosCartaPublica;
  tarjeta: TextosTarjeta;
  /** The list this plato goes back to; the QR carta uses the default. */
  volverA?: string;
  /** Extra footer content (the take away tab adds its "Agregar al pedido" here). */
  accion?: (a: AccionPlato) => ReactNode;
}) {
  const plato = useQuery(api.cartaPublica.plato, { productId });
  const sinConexion = useAvisoConexion();
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const elegidas = plato ? (opcionesElegidas(seleccion, plato.grupos) as Id<"modifierOptions">[]) : [];
  const precio = useQuery(
    api.cartaPublica.precio,
    plato && plato.disponible ? { productId: plato._id, opciones: elegidas } : "skip",
  );
  // Keep the last server price on screen while the next selection is priced.
  const [ultimoPrecio, setUltimoPrecio] = useState(precio);
  if (precio !== undefined && precio !== ultimoPrecio) setUltimoPrecio(precio);
  const mostrado = precio ?? ultimoPrecio;

  const volver = (
    <Link href={volverA} className="inline-flex min-h-11 items-center self-start font-sans font-semibold text-primary underline underline-offset-4">
      ← {t.plato.volver}
    </Link>
  );

  if (plato === undefined) {
    return sinConexion ? <SinConexion t={t.sinConexion} /> : <p className="text-text-muted">{t.cargando}</p>;
  }
  if (plato === null) {
    return (
      <>
        {volver}
        <Vacio {...t.plato.noEncontrado} />
      </>
    );
  }

  return (
    // On a computer: the plato stays on the left and its options, total and action go on the right.
    <article data-ancho className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10 lg:[&>:not(header):not([data-opciones])]:col-span-2">
      {volver}
      {sinConexion && <AvisoDesactualizada texto={t.desactualizada} />}
      <header
        className={
          plato.fotoUrl === null ? "papel flex flex-col gap-2 p-5 lg:sticky lg:top-4" : "flex flex-col gap-3 lg:sticky lg:top-4"
        }
      >
        {plato.fotoUrl !== null && (
          // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL
          <img
            src={plato.fotoUrl}
            alt={rellenar(tarjeta.fotoAlt, { nombre: plato.nombre })}
            width={640}
            height={360}
            className="aspect-[4/3] max-h-80 w-full lg:max-h-none rounded-3xl border border-rule object-cover shadow-xl"
          />
        )}
        <h1 className="cartel relative text-4xl">{plato.nombre}</h1>
        {plato.descripcion !== null && (
          <p className="relative font-serif text-lg leading-snug text-text-muted italic">{plato.descripcion}</p>
        )}
        {plato.etiquetas.length > 0 && (
          <p className="rotulo relative">{plato.etiquetas.map((e) => tarjeta.etiquetas[e] ?? e).join(" · ")}</p>
        )}
        {!plato.disponible && (
          <p role="status" className="relative rounded-xl bg-accent px-3 py-2 font-semibold text-on-accent">
            {t.agotado}. {t.plato.agotado}
          </p>
        )}
      </header>

      <div data-opciones className="flex flex-col gap-5">
        {plato.grupos.map((grupo) => {
          const actuales = seleccion[grupo._id] ?? [];
          const tipo = grupo.maximo === 1 ? "radio" : "checkbox";
          return (
            <fieldset key={grupo._id} disabled={!plato.disponible} className="flex flex-col gap-2">
              <legend className="mb-1 flex w-full flex-wrap items-baseline justify-between gap-2">
                <span className="cartel text-2xl">{grupo.nombre}</span>
                <span className="font-sans text-sm text-text-muted">{reglaGrupo(grupo, t.plato.regla)}</span>
              </legend>
              {grupo.opciones.map((opcion) => {
                const elegida = actuales.includes(opcion._id);
                const lleno = tipo === "checkbox" && !elegida && actuales.length >= grupo.maximo;
                return (
                  <label
                    key={opcion._id}
                    className={`papel flex min-h-12 items-center gap-3 rounded-2xl px-4 py-2 font-sans transition has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary/25 ${lleno || !plato.disponible ? "text-text-muted" : ""}`}
                  >
                    <input
                      type={tipo}
                      name={grupo._id}
                      checked={elegida}
                      disabled={lleno}
                      onChange={() => setSeleccion((s) => alternarOpcion(s, grupo, opcion._id))}
                      onClick={() => {
                        // A checked radio fires no change event: let an optional single group clear it.
                        if (tipo === "radio" && elegida) setSeleccion((s) => alternarOpcion(s, grupo, opcion._id));
                      }}
                      className="size-5 accent-primary"
                    />
                    <span className="flex-1">{opcion.nombre}</span>
                    {opcion.precioAdicional > 0 && (
                      <span className="cifras text-sm">+ {formatearPesos(opcion.precioAdicional)}</span>
                    )}
                  </label>
                );
              })}
            </fieldset>
          );
        })}

        <footer className="kraft sticky bottom-24 z-20 lg:bottom-4 flex flex-col gap-3 p-4">
          <p className="flex items-baseline justify-between gap-3">
            <span className="rotulo">{t.plato.total}</span>
            <span className="cifras font-sans text-3xl font-bold text-primary" aria-live="polite">
              {formatearPesos(plato.disponible && mostrado ? mostrado.total : plato.precio)}
            </span>
          </p>
          {plato.disponible && mostrado && !mostrado.completa && (
            <p className="text-sm text-text-muted">{t.plato.incompleto}</p>
          )}
          {plato.mediaPorcion && !accion && (
            <p className="text-sm text-text-muted">
              {rellenar(t.plato.mediaPorcion, { precio: formatearPesos(precioMedia(plato.disponible && mostrado ? mostrado.total : plato.precio)) })}
            </p>
          )}
          {plato.disponible && accion?.({ plato, elegidas, precioUnitario: precio?.completa ? precio.total : null })}
        </footer>
      </div>
    </article>
  );
}
