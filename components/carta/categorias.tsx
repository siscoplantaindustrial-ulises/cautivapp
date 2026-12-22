"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { accionesDeFila, botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { mover } from "@/lib/carta/orden";
import { AvisosCarta, botonIcono, useAccionCarta } from "./use-accion-carta";

interface Props {
  categorias: Doc<"categories">[];
  seleccionada: string | undefined;
  onSeleccionar: (id: string) => void;
  copy: BarCopy;
  puedeEditar: boolean;
  /** False while a search shows only part of the list: moving would send partial ids. */
  reordenable?: boolean;
}

/** Categorías en orden: elegir, crear, renombrar, activar, reordenar y borrar (si está vacía). */
export function Categorias({ categorias, seleccionada, onSeleccionar, copy, puedeEditar, reordenable = true }: Props) {
  const textos = copy.carta;
  const t = textos.categorias;
  const reordenar = useMutation(api.categories.reordenar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);

  function mueve(indice: number, delta: -1 | 1) {
    const ids = mover(
      categorias.map((c) => c._id),
      indice,
      delta,
    );
    if (ids) void accion.correr(() => reordenar({ ids }), "");
  }

  return (
    <section aria-labelledby="carta-categorias" className="flex flex-col gap-3">
      <h2 id="carta-categorias" className="cartel text-2xl">
        {t.titulo}
      </h2>
      {puedeEditar && <NuevaCategoria copy={copy} />}
      {categorias.length === 0 ? (
        <p className="text-text-muted">{t.vacia}</p>
      ) : (
        <ul className="flex flex-col border-t border-rule">
          {categorias.map((c, i) => (
            <FilaCategoria
              key={c._id}
              categoria={c}
              elegida={c._id === seleccionada}
              onSeleccionar={() => onSeleccionar(c._id)}
              copy={copy}
              puedeEditar={puedeEditar}
              alSubir={reordenable && i > 0 ? () => mueve(i, -1) : undefined}
              alBajar={reordenable && i < categorias.length - 1 ? () => mueve(i, 1) : undefined}
              ocupado={accion.pendiente}
            />
          ))}
        </ul>
      )}
      <AvisosCarta error={accion.error} hecho={null} aviso={null} />
    </section>
  );
}

function NuevaCategoria({ copy }: { copy: BarCopy }) {
  const t = copy.carta.categorias;
  const crear = useMutation(api.categories.crear);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  const [nombre, setNombre] = useState("");

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = await accion.correr(() => crear({ nombre }), t.hecho.creada);
    if (r.ok) setNombre("");
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className={`${etiqueta} min-w-56 flex-1`}>
          {t.nombre}
          <input className={campo} value={nombre} maxLength={100} required onChange={(e) => setNombre(e.target.value)} />
        </label>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
          {t.crear}
        </button>
      </div>
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={null} />
    </form>
  );
}

function FilaCategoria({
  categoria,
  elegida,
  onSeleccionar,
  copy,
  puedeEditar,
  alSubir,
  alBajar,
  ocupado,
}: {
  categoria: Doc<"categories">;
  elegida: boolean;
  onSeleccionar: () => void;
  copy: BarCopy;
  puedeEditar: boolean;
  alSubir?: () => void;
  alBajar?: () => void;
  ocupado: boolean;
}) {
  const textos = copy.carta;
  const t = textos.categorias;
  const actualizar = useMutation(api.categories.actualizar);
  const setActiva = useMutation(api.categories.setActiva);
  const eliminar = useMutation(api.categories.eliminar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const [modo, setModo] = useState<"renombrar" | "borrar" | null>(null);
  const [nombre, setNombre] = useState(categoria.nombre);
  // S14: la versión que se vio al abrir el renombrado, no la que llega después.
  const [versionVista, setVersionVista] = useState(categoria.version);
  const id = categoria._id;

  return (
    <li className="flex flex-col gap-2 border-b border-rule py-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={elegida}
          aria-label={`${t.verProductos}: ${categoria.nombre}`}
          onClick={onSeleccionar}
          className={`min-h-12 min-w-40 flex-1 rounded-md border border-l-4 px-3 text-left font-semibold transition-colors ${
            elegida
              ? "border-on-seleccion bg-seleccion text-on-seleccion"
              : `border-rule border-l-ornament bg-surface hover:border-primary ${categoria.activa ? "" : "text-text-muted"}`
          }`}
        >
          {categoria.nombre}
          {!categoria.activa && <span className="ml-2 text-sm font-normal">· {t.inactiva}</span>}
        </button>
        {puedeEditar && (
          <>
            <button
              type="button"
              className={botonIcono}
              disabled={!alSubir || ocupado}
              aria-label={rellenar(t.subirA, { nombre: categoria.nombre })}
              onClick={alSubir}
            >
              ↑
            </button>
            <button
              type="button"
              className={botonIcono}
              disabled={!alBajar || ocupado}
              aria-label={rellenar(t.bajarA, { nombre: categoria.nombre })}
              onClick={alBajar}
            >
              ↓
            </button>
          </>
        )}
      </div>

      {puedeEditar && modo === null && (
        <div className={accionesDeFila}>
          <button type="button" className={botonSecundario} onClick={() => {
              setNombre(categoria.nombre);
              setVersionVista(categoria.version);
              setModo("renombrar");
            }}>
            {t.renombrar}
          </button>
          <button
            type="button"
            className={botonSecundario}
            disabled={accion.pendiente}
            onClick={() =>
              accion.correr(
                () => setActiva({ categoryId: id, activa: !categoria.activa }),
                categoria.activa ? t.hecho.desactivada : t.hecho.activada,
              )
            }
          >
            {categoria.activa ? t.desactivar : t.activar}
          </button>
          <button type="button" className={botonPeligro} onClick={() => setModo("borrar")}>
            {textos.comunes.eliminar}
          </button>
        </div>
      )}

      {modo === "renombrar" && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await accion.correr(
              () => actualizar({ categoryId: id, versionVista, nombre }),
              t.hecho.renombrada,
            );
            if (r.ok) setModo(null);
          }}
        >
          <label className={`${etiqueta} min-w-56 flex-1`}>
            {t.nombre}
            <input className={campo} value={nombre} maxLength={100} required onChange={(e) => setNombre(e.target.value)} />
          </label>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
            {textos.comunes.guardar}
          </button>
          <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
            {textos.comunes.cancelar}
          </button>
        </form>
      )}

      {modo === "borrar" && (
        <div
          role="alertdialog"
          aria-label={rellenar(t.confirmarEliminar, { nombre: categoria.nombre })}
          className={`${tarjeta} flex flex-col gap-3`}
        >
          <p className="font-bold">{rellenar(t.confirmarEliminar, { nombre: categoria.nombre })}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={async () => {
                const r = await accion.correr(() => eliminar({ categoryId: id }), t.hecho.eliminada, t.noVacia);
                if (r.ok || r.codigo === "CONFLICT") setModo(null);
              }}
            >
              {textos.comunes.eliminar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
              {textos.comunes.cancelar}
            </button>
          </div>
        </div>
      )}

      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />
    </li>
  );
}
