"use client";

import { useMutation } from "convex/react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { Etiqueta } from "@/convex/_lib/carta";
import { rellenar } from "@/lib/acceso/personal";
import { botonPrincipal, botonSecundario, campo } from "@/components/acceso/estilos";
import { centavosATexto, formatearPesos, parsearPesos } from "@/lib/carta/dinero";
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
  puedeEditar,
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
  const actualizar = useMutation(api.products.actualizar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  // `version`: the one seen when the field opened (S14), not one that arrives while typing.
  const [precio, setPrecio] = useState<{ texto: string; version: number; mal: boolean } | null>(null);
  const botonPrecio = useRef<HTMLButtonElement>(null);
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
  const editandoPrecio = puedeEditar && !orden ? precio : null;

  function cerrarPrecio() {
    setPrecio(null);
    botonPrecio.current?.focus();
  }

  async function guardarPrecio(e: FormEvent) {
    e.preventDefault();
    if (precio === null || accion.pendiente) return;
    const centavos = parsearPesos(precio.texto);
    if (centavos === null) {
      setPrecio({ ...precio, mal: true });
      return;
    }
    if (centavos === producto.precio) return cerrarPrecio();
    const r = await accion.correr(() => actualizar({ productId: id, versionVista: precio.version, precio: centavos }), t.precioGuardado);
    if (r.ok) cerrarPrecio();
  }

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
        aria-label={rellenar(puedeEditar ? t.form.tituloEditar : t.abrir, { nombre: producto.nombre })}
        onClick={() => onAbrir(id)}
        className="min-w-0 text-left after:absolute after:inset-0"
      >
        <span className={`block font-semibold ${producto.activo ? "" : "text-text-muted"}`}>{producto.nombre}</span>
        <span className="block text-sm text-text-muted">
          {!producto.activo && <span>{t.inactivo}</span>}
          {!producto.activo && detalle.length > 0 && " · "}
          {detalle.join(" · ")}
          {sinSector(producto) && <span className="font-semibold text-danger"> ⚠ {t.sinSectores}</span>}
          {puedeEditar && (
            <>
              {(!producto.activo || detalle.length > 0 || sinSector(producto)) && " · "}
              <span className="font-semibold text-primary underline underline-offset-4">{t.editar}</span>
            </>
          )}
        </span>
      </button>
      {puedeEditar && !orden ? (
        <button
          ref={botonPrecio}
          type="button"
          aria-label={rellenar(t.cambiarPrecio, { nombre: producto.nombre, precio: formatearPesos(producto.precio) })}
          aria-expanded={editandoPrecio !== null}
          onClick={() => setPrecio(precio === null ? { texto: centavosATexto(producto.precio), version: producto.version, mal: false } : null)}
          className="cifras relative z-10 min-h-11 justify-self-end rounded-lg px-2 text-right font-bold underline decoration-dotted underline-offset-4 hover:text-primary"
        >
          {formatearPesos(producto.precio)}
        </button>
      ) : (
        <p className="cifras text-right font-bold">{formatearPesos(producto.precio)}</p>
      )}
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
          <div className="flex items-center gap-1">
          {/* One tap: sold out for today, or back on sale. "Until further notice" stays in the menu. */}
          <button
            type="button"
            role="switch"
            aria-checked={producto.disponible}
            aria-label={rellenar(t.interruptor, { nombre: producto.nombre, estado })}
            disabled={accion.pendiente}
            onClick={() =>
              void (producto.disponible
                ? accion.correr(() => marcarAgotado({ productId: id, hastaNuevoAviso: false }), d.hecho.agotado)
                : accion.correr(() => marcarDisponible({ productId: id }), d.hecho.disponible))
            }
            className={`relative z-10 flex min-h-11 items-center gap-2 rounded-full px-1 text-left text-sm leading-tight font-semibold disabled:opacity-50 ${producto.disponible ? "text-text-muted" : "text-danger"}`}
          >
            <span aria-hidden="true" className={`flex h-6 w-10 flex-none items-center rounded-full p-0.5 transition-colors ${producto.disponible ? "justify-end bg-success" : "justify-start bg-danger"}`}>
              <span className="size-5 rounded-full bg-bg shadow-sm" />
            </span>
            {estado}
          </button>
          <Menu
            etiqueta={rellenar(t.cambiarEstado, { nombre: producto.nombre, estado })}
            claseBoton="flex size-11 items-center justify-center rounded-full text-text-muted hover:text-text"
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
            <span aria-hidden="true">▾</span>
          </Menu>
          </div>
        ) : (
          <p className={claseEstado}>
            {punto}
            {estado}
          </p>
        )}
      </div>
      {editandoPrecio && (
        <form
          onSubmit={guardarPrecio}
          onKeyDown={(e) => {
            if (e.key === "Escape") cerrarPrecio();
          }}
          className="relative z-10 col-span-full flex flex-wrap items-center justify-end gap-2 max-sm:[&>button]:px-4!"
        >
          <input
            autoFocus
            onFocus={(e) => e.target.select()}
            inputMode="decimal"
            autoComplete="off"
            aria-label={rellenar(t.precioNuevo, { nombre: producto.nombre })}
            aria-invalid={editandoPrecio.mal}
            aria-describedby={editandoPrecio.mal ? `precio-mal-${id}` : undefined}
            className={`${campo} cifras w-36! min-w-24 text-right max-sm:w-0! max-sm:flex-1`}
            value={editandoPrecio.texto}
            onChange={(e) => setPrecio({ ...editandoPrecio, texto: e.target.value, mal: false })}
          />
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            {textos.comunes.guardar}
          </button>
          <button type="button" className={botonSecundario} onClick={cerrarPrecio}>
            {textos.comunes.cancelar}
          </button>
          {editandoPrecio.mal && (
            <p id={`precio-mal-${id}`} role="alert" className="w-full text-right text-sm font-semibold text-danger">
              {t.form.precioInvalido}
            </p>
          )}
        </form>
      )}
      {/* El cambio de estado se ve en la fila: el aviso queda solo para lectores de pantalla. */}
      <p role="status" className="sr-only">
        {accion.hecho}
      </p>
      {(accion.error || accion.aviso) && (
        <div className="col-span-full">
          <AvisosCarta error={accion.error} hecho={null} aviso={accion.aviso} />
        </div>
      )}
    </li>
  );
}
