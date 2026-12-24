"use client";

import { useMutation } from "convex/react";
import { useState, type ReactNode } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { Etiqueta } from "@/convex/_lib/carta";
import { rellenar } from "@/lib/acceso/personal";
import { formatearPesos } from "@/lib/carta/dinero";
import { etiquetaDisponibilidad } from "@/lib/carta/disponibilidad";
import { mover } from "@/lib/carta/orden";
import { sinSector } from "@/lib/carta/sectores";
import { Menu } from "@/components/panel/menu";
import type { Producto } from "./tipos";
import { AvisosCarta, botonIcono, useAccionCarta } from "./use-accion-carta";

interface Comunes {
  categorias: Doc<"categories">[];
  sectores: Doc<"productionSectors">[];
  copy: BarCopy;
  zonaHoraria: string;
  puedeEditar: boolean;
  puedeDisponibilidad: boolean;
  onAbrir: (id: string) => void;
}

/** Platos de la categoría elegida, o los resultados de la búsqueda (sin `categoriaId`). */
export function Productos({
  titulo,
  productos,
  vacio,
  categoriaId,
  abierto,
  acciones,
  ...comunes
}: Comunes & {
  titulo: string;
  productos: Producto[];
  vacio: string;
  categoriaId?: Id<"categories">;
  abierto?: string;
  acciones: ReactNode;
}) {
  const { copy, puedeEditar } = comunes;
  const t = copy.carta.productos;
  const reordenar = useMutation(api.products.reordenar);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  const [ordenando, setOrdenando] = useState(false);

  function mueve(indice: number, delta: -1 | 1) {
    const ids = mover(
      productos.map((p) => p._id),
      indice,
      delta,
    );
    if (ids && categoriaId) void accion.correr(() => reordenar({ categoryId: categoriaId, ids }), "");
  }

  return (
    <section aria-labelledby="carta-productos" className="@container flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 border-b border-rule pb-1">
        <h2 id="carta-productos" className="cartel text-2xl">
          {titulo}
        </h2>
        <p className="text-sm text-text-muted">
          {productos.length === 1 ? t.cantidad.uno : rellenar(t.cantidad.otros, { n: productos.length })}
        </p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3">
          {puedeEditar && categoriaId && productos.length > 1 && (
            <button
              type="button"
              className="min-h-11 rounded-lg px-2 text-sm font-semibold text-text-muted hover:text-primary"
              onClick={() => setOrdenando((v) => !v)}
            >
              {ordenando ? t.finOrden : t.ordenar}
            </button>
          )}
          {acciones}
        </div>
      </div>
      <AvisosCarta error={accion.error} hecho={null} aviso={null} />
      {productos.length === 0 ? (
        <p role="status" className="py-8 text-text-muted">
          {vacio}
        </p>
      ) : (
        <ul className="flex flex-col">
          {productos.map((p, i) => (
            <FilaProducto
              key={p._id}
              {...comunes}
              producto={p}
              seleccionado={p._id === abierto}
              mostrarCategoria={!categoriaId}
              orden={
                ordenando && categoriaId
                  ? {
                      alSubir: i > 0 ? () => mueve(i, -1) : undefined,
                      alBajar: i < productos.length - 1 ? () => mueve(i, 1) : undefined,
                      ocupado: accion.pendiente,
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function FilaProducto({
  producto,
  seleccionado,
  mostrarCategoria,
  orden,
  categorias,
  sectores,
  copy,
  zonaHoraria,
  puedeDisponibilidad,
  onAbrir,
}: Comunes & {
  producto: Producto;
  seleccionado: boolean;
  mostrarCategoria: boolean;
  orden?: { alSubir?: () => void; alBajar?: () => void; ocupado: boolean };
}) {
  const textos = copy.carta;
  const t = textos.productos;
  const d = textos.disponibilidad;
  const marcarAgotado = useMutation(api.disponibilidad.marcarAgotado);
  const marcarDisponible = useMutation(api.disponibilidad.marcarDisponible);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const id = producto._id;
  const nombresSectores = producto.sectores
    .map((s) => sectores.find((x) => x._id === s)?.nombre)
    .filter((n): n is string => n !== undefined);
  const detalle = [
    mostrarCategoria ? categorias.find((c) => c._id === producto.categoryId)?.nombre : undefined,
    ...producto.etiquetas.map((e) => t.etiquetas[e as Etiqueta] ?? e),
    ...nombresSectores.map((n) => n.charAt(0).toUpperCase() + n.slice(1)),
  ].filter(Boolean);
  const estado = etiquetaDisponibilidad(producto, zonaHoraria, {
    disponible: d.estadoDisponible,
    agotadoHasta: d.estadoAgotadoHasta,
    hastaNuevoAviso: d.estadoHastaNuevoAviso,
  });
  const apagado = producto.activo ? "" : "opacity-50";
  const claseEstado = `flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-semibold whitespace-nowrap ${
    producto.disponible ? "border-transparent text-text-muted" : "border-danger text-danger"
  }`;
  const punto = <span aria-hidden="true" className={`size-2 flex-none rounded-full ${producto.disponible ? "bg-success" : "bg-danger"}`} />;

  return (
    <li
      className={`relative grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-rule px-2 py-3 hover:bg-text/5 @2xl:grid-cols-[3rem_minmax(0,1fr)_7rem_17rem] ${seleccionado ? "bg-text/5" : ""}`}
    >
      {producto.fotoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Convex Storage, sin dominio fijo para next/image
        <img src={producto.fotoUrl} alt="" width={48} height={48} className={`size-12 rounded-xl object-cover ${apagado}`} />
      ) : (
        <span aria-hidden="true" className={`flex size-12 items-center justify-center rounded-xl bg-text/5 text-lg text-text-muted ${apagado}`}>
          {producto.nombre.charAt(0)}
        </span>
      )}
      {/* El ::after estira el botón a toda la fila; lo demás que se toca va por encima (z-10). */}
      <button
        type="button"
        aria-label={rellenar(t.abrir, { nombre: producto.nombre })}
        onClick={() => onAbrir(id)}
        className="min-w-0 text-left after:absolute after:inset-0"
      >
        <span className={`block font-semibold ${producto.activo ? "" : "text-text-muted"}`}>{producto.nombre}</span>
        <span className="block text-sm text-text-muted">
          {!producto.activo && <span>{t.inactivo}</span>}
          {!producto.activo && detalle.length > 0 && " · "}
          {detalle.join(" · ")}
          {sinSector(producto) && <span className="font-semibold text-danger"> ⚠ {t.sinSectores}</span>}
        </span>
      </button>
      <p className="cifras text-right font-bold">{formatearPesos(producto.precio)}</p>
      <div className="col-span-2 col-start-2 justify-self-start @2xl:col-span-1 @2xl:col-start-auto @2xl:justify-self-end">
        {orden ? (
          <div className="relative z-10 flex gap-1.5">
            <button
              type="button"
              className={botonIcono}
              disabled={!orden.alSubir || orden.ocupado}
              aria-label={rellenar(t.subirA, { nombre: producto.nombre })}
              onClick={orden.alSubir}
            >
              ↑
            </button>
            <button
              type="button"
              className={botonIcono}
              disabled={!orden.alBajar || orden.ocupado}
              aria-label={rellenar(t.bajarA, { nombre: producto.nombre })}
              onClick={orden.alBajar}
            >
              ↓
            </button>
          </div>
        ) : puedeDisponibilidad ? (
          <Menu
            etiqueta={rellenar(t.cambiarEstado, { nombre: producto.nombre, estado })}
            claseBoton={`${claseEstado} hover:border-rule`}
            deshabilitado={accion.pendiente}
            opciones={[
              {
                texto: d.disponible,
                deshabilitada: producto.disponible,
                alElegir: () => void accion.correr(() => marcarDisponible({ productId: id }), d.hecho.disponible),
              },
              {
                texto: d.agotadoHoy,
                alElegir: () => void accion.correr(() => marcarAgotado({ productId: id, hastaNuevoAviso: false }), d.hecho.agotado),
              },
              {
                texto: d.hastaNuevoAviso,
                alElegir: () => void accion.correr(() => marcarAgotado({ productId: id, hastaNuevoAviso: true }), d.hecho.agotado),
              },
            ]}
          >
            {punto}
            {estado}
            <span aria-hidden="true">▾</span>
          </Menu>
        ) : (
          <p className={claseEstado}>
            {punto}
            {estado}
          </p>
        )}
      </div>
      {/* El cambio de estado se ve en la fila: el aviso queda solo para lectores de pantalla. */}
      <p role="status" className="sr-only">
        {accion.hecho}
      </p>
      {accion.error && (
        <div className="col-span-full">
          <AvisosCarta error={accion.error} hecho={null} aviso={null} />
        </div>
      )}
    </li>
  );
}
