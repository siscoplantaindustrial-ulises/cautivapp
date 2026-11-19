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
    <Link href={volverA} className="self-start font-semibold underline underline-offset-4">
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
    <article className="flex flex-col gap-5">
      {volver}
      {sinConexion && <AvisoDesactualizada texto={t.desactualizada} />}
      <header className="flex flex-col gap-2">
        {plato.fotoUrl !== null && (
          // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL
          <img
            src={plato.fotoUrl}
            alt={rellenar(tarjeta.fotoAlt, { nombre: plato.nombre })}
            width={640}
            height={360}
            className="aspect-video max-h-64 w-full rounded-lg object-cover"
          />
        )}
        <h1 className="cartel text-4xl">{plato.nombre}</h1>
        {plato.descripcion !== null && <p className="text-text-muted">{plato.descripcion}</p>}
        {plato.etiquetas.length > 0 && (
          <p className="text-sm text-text-muted">{plato.etiquetas.map((e) => tarjeta.etiquetas[e] ?? e).join(" · ")}</p>
        )}
        {!plato.disponible && (
          <p role="status" className="rounded-md bg-danger px-3 py-2 font-semibold text-bg">
            {t.agotado}. {t.plato.agotado}
          </p>
        )}
      </header>

      {plato.grupos.map((grupo) => {
        const actuales = seleccion[grupo._id] ?? [];
        const tipo = grupo.maximo === 1 ? "radio" : "checkbox";
        return (
          <fieldset key={grupo._id} disabled={!plato.disponible} className="flex flex-col gap-1">
            <legend className="mb-1 flex w-full flex-wrap items-baseline justify-between gap-2">
              <span className="text-lg font-bold">{grupo.nombre}</span>
              <span className="text-sm text-text-muted">{reglaGrupo(grupo, t.plato.regla)}</span>
            </legend>
            {grupo.opciones.map((opcion) => {
              const elegida = actuales.includes(opcion._id);
              const lleno = tipo === "checkbox" && !elegida && actuales.length >= grupo.maximo;
              return (
                <label
                  key={opcion._id}
                  className={`flex min-h-11 items-center gap-3 border-b border-rule py-2 ${lleno || !plato.disponible ? "text-text-muted" : ""}`}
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

      <footer className="sticky bottom-24 flex flex-col gap-3 rounded-lg border border-rule bg-surface p-4">
        <p className="flex items-baseline justify-between gap-3">
          <span className="font-semibold">{t.plato.total}</span>
          <span className="cifras text-2xl font-bold" aria-live="polite">
            {formatearPesos(plato.disponible && mostrado ? mostrado.total : plato.precio)}
          </span>
        </p>
        {plato.disponible && mostrado && !mostrado.completa && (
          <p className="text-sm text-text-muted">{t.plato.incompleto}</p>
        )}
        {plato.disponible && accion?.({ plato, elegidas, precioUnitario: precio?.completa ? precio.total : null })}
      </footer>
    </article>
  );
}
