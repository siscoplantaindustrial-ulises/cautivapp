"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { mover } from "@/lib/carta/orden";
import { Dialogo } from "@/components/panel/dialogo";
import { Menu } from "@/components/panel/menu";
import type { Producto } from "./tipos";
import { AvisosCarta, useAccionCarta } from "./use-accion-carta";

/** Columna de categorías (fila deslizable en el celular): solo elegir y crear. */
export function Categorias({
  categorias,
  productos,
  seleccionada,
  onSeleccionar,
  copy,
  puedeEditar,
}: {
  categorias: Doc<"categories">[];
  productos: Producto[];
  seleccionada: string | undefined;
  onSeleccionar: (id: string) => void;
  copy: BarCopy;
  puedeEditar: boolean;
}) {
  const t = copy.carta.categorias;
  const [creando, setCreando] = useState(false);

  return (
    <nav aria-label={t.titulo} className="min-w-0 lg:sticky lg:top-6">
      {categorias.length === 0 && <p className="mb-2 text-text-muted">{t.vacia}</p>}
      <ul className="flex gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] lg:flex-col lg:gap-0.5 lg:overflow-visible lg:p-0">
        {categorias.map((c) => {
          const elegida = c._id === seleccionada;
          return (
            <li key={c._id} className="flex-none">
              <button
                type="button"
                aria-pressed={elegida}
                onClick={() => onSeleccionar(c._id)}
                className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-3.5 text-left font-semibold transition-colors lg:border-transparent ${
                  elegida ? "border-transparent bg-seleccion text-on-seleccion" : "border-rule text-text-muted hover:bg-text/5 hover:text-text"
                }`}
              >
                <span>
                  {c.nombre}
                  {!c.activa && <span className="block text-xs font-normal">{t.inactiva}</span>}
                </span>
                <span className="cifras text-xs font-normal">{productos.filter((p) => p.categoryId === c._id).length}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {puedeEditar && (
        <div className="mt-1 lg:mt-3 lg:border-t lg:border-rule lg:pt-2">
          <button
            type="button"
            className="min-h-12 w-full rounded-xl px-3.5 text-left text-sm font-semibold text-text-muted hover:text-primary"
            onClick={() => setCreando(true)}
          >
            + {t.nueva}
          </button>
        </div>
      )}
      {creando && (
        <Dialogo etiqueta={t.nueva} alCerrar={() => setCreando(false)}>
          <NombreCategoria copy={copy} onListo={() => setCreando(false)} />
        </Dialogo>
      )}
    </nav>
  );
}

/** Crear (sin `categoria`) o renombrar: un solo campo. */
function NombreCategoria({ categoria, copy, onListo }: { categoria?: Doc<"categories">; copy: BarCopy; onListo: () => void }) {
  const textos = copy.carta;
  const t = textos.categorias;
  const crear = useMutation(api.categories.crear);
  const actualizar = useMutation(api.categories.actualizar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const [nombre, setNombre] = useState(categoria?.nombre ?? "");
  // S14: la versión que se vio al abrir el renombrado, no la que llega después.
  const [versionVista] = useState(categoria?.version ?? 0);
  const titulo = categoria ? t.renombrar : t.nueva;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = categoria
      ? await accion.correr(() => actualizar({ categoryId: categoria._id, versionVista, nombre }), t.hecho.renombrada)
      : await accion.correr(() => crear({ nombre }), t.hecho.creada);
    if (r.ok && !(typeof r.valor === "object" && r.valor !== null && "sobrescribio" in r.valor && r.valor.sobrescribio)) {
      onListo();
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4 p-5">
      <h2 className="cartel text-2xl">{titulo}</h2>
      <label className={etiqueta}>
        {t.nombre}
        <input className={campo} value={nombre} maxLength={100} required autoFocus onChange={(e) => setNombre(e.target.value)} />
      </label>
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={botonSecundario} onClick={onListo}>
          {textos.comunes.cancelar}
        </button>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
          {categoria ? textos.comunes.guardar : t.crear}
        </button>
      </div>
    </form>
  );
}

/** Menú de la categoría que se está viendo: renombrar, mover, ocultar y borrar (si está vacía). */
export function AccionesCategoria({
  categoria,
  categorias,
  copy,
}: {
  categoria: Doc<"categories">;
  categorias: Doc<"categories">[];
  copy: BarCopy;
}) {
  const textos = copy.carta;
  const t = textos.categorias;
  const reordenar = useMutation(api.categories.reordenar);
  const setActiva = useMutation(api.categories.setActiva);
  const eliminar = useMutation(api.categories.eliminar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const [modo, setModo] = useState<"renombrar" | "borrar" | null>(null);
  const id = categoria._id;
  const indice = categorias.findIndex((c) => c._id === id);
  const pregunta = rellenar(t.confirmarEliminar, { nombre: categoria.nombre });

  function mueve(delta: -1 | 1) {
    const ids = mover(
      categorias.map((c) => c._id),
      indice,
      delta,
    );
    if (ids) void accion.correr(() => reordenar({ ids }), "");
  }

  return (
    <>
      <Menu
        etiqueta={rellenar(t.opciones, { nombre: categoria.nombre })}
        claseBoton="min-h-11 rounded-lg px-2 text-sm font-semibold text-text-muted hover:text-primary"
        deshabilitado={accion.pendiente}
        opciones={[
          { texto: t.renombrar, alElegir: () => setModo("renombrar") },
          { texto: t.subir, alElegir: () => mueve(-1), deshabilitada: indice <= 0 },
          { texto: t.bajar, alElegir: () => mueve(1), deshabilitada: indice >= categorias.length - 1 },
          {
            texto: categoria.activa ? t.desactivar : t.activar,
            alElegir: () =>
              void accion.correr(
                () => setActiva({ categoryId: id, activa: !categoria.activa }),
                categoria.activa ? t.hecho.desactivada : t.hecho.activada,
              ),
          },
          { texto: t.eliminar, alElegir: () => setModo("borrar"), peligro: true },
        ]}
      >
        {t.menu} ⋯
      </Menu>
      {(accion.error || accion.hecho) && (
        <div className="basis-full text-sm">
          <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={null} />
        </div>
      )}
      {modo === "renombrar" && (
        <Dialogo etiqueta={t.renombrar} alCerrar={() => setModo(null)}>
          <NombreCategoria categoria={categoria} copy={copy} onListo={() => setModo(null)} />
        </Dialogo>
      )}
      {modo === "borrar" && (
        <Dialogo etiqueta={pregunta} alCerrar={() => setModo(null)}>
          <div className="flex flex-col gap-4 p-5">
            <p className="font-bold">{pregunta}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
                {textos.comunes.cancelar}
              </button>
              <button
                type="button"
                className={botonPeligro}
                disabled={accion.pendiente}
                onClick={async () => {
                  await accion.correr(() => eliminar({ categoryId: id }), t.hecho.eliminada, t.noVacia);
                  // El resultado (o el porqué del rechazo) se lee junto al título de la categoría.
                  setModo(null);
                }}
              >
                {textos.comunes.eliminar}
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}
