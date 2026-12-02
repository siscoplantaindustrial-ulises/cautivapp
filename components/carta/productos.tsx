"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { ETIQUETAS, SECTOR_OBLIGATORIO_MSG, type Etiqueta } from "@/convex/_lib/carta";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { centavosATexto, formatearPesos, parsearPesos } from "@/lib/carta/dinero";
import { etiquetaDisponibilidad } from "@/lib/carta/disponibilidad";
import { mover } from "@/lib/carta/orden";
import { sinSector } from "@/lib/carta/sectores";
import type { Producto } from "./tipos";
import { FotoProducto } from "./foto";
import { AvisosCarta, botonIcono, useAccionCarta } from "./use-accion-carta";
import { Variantes } from "./variantes";

interface Props {
  categoria: Doc<"categories">;
  categorias: Doc<"categories">[];
  productos: Producto[];
  sectores: Doc<"productionSectors">[];
  copy: BarCopy;
  zonaHoraria: string;
  puedeEditar: boolean;
  puedeDisponibilidad: boolean;
  /** False while a search shows only part of the category: moving would send partial ids. */
  reordenable?: boolean;
}

/** Platos de la categoría elegida: lista densa con precio, etiquetas, sectores, estado y acciones. */
export function Productos({ categoria, categorias, productos, sectores, copy, zonaHoraria, puedeEditar, puedeDisponibilidad, reordenable = true }: Props) {
  const t = copy.carta.productos;
  const reordenar = useMutation(api.products.reordenar);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  const [creando, setCreando] = useState(false);

  function mueve(indice: number, delta: -1 | 1) {
    const ids = mover(
      productos.map((p) => p._id),
      indice,
      delta,
    );
    if (ids) void accion.correr(() => reordenar({ categoryId: categoria._id, ids }), "");
  }

  return (
    <section aria-labelledby="carta-productos" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="carta-productos" className="cartel text-2xl">
          {rellenar(t.titulo, { categoria: categoria.nombre })}
        </h2>
        {puedeEditar && !creando && (
          <button type="button" className={botonPrincipal} onClick={() => setCreando(true)}>
            {t.nuevo}
          </button>
        )}
      </div>
      {creando && (
        <FormularioProducto
          key="nuevo"
          copy={copy}
          categorias={categorias}
          sectores={sectores}
          categoriaInicial={categoria._id}
          onListo={() => setCreando(false)}
        />
      )}
      {productos.length === 0 ? (
        <p className="text-text-muted">{t.vacio}</p>
      ) : (
        <ul className="flex flex-col border-t border-rule">
          {productos.map((p, i) => (
            <FilaProducto
              key={p._id}
              producto={p}
              categorias={categorias}
              sectores={sectores}
              copy={copy}
              zonaHoraria={zonaHoraria}
              puedeEditar={puedeEditar}
              puedeDisponibilidad={puedeDisponibilidad}
              alSubir={reordenable && i > 0 ? () => mueve(i, -1) : undefined}
              alBajar={reordenable && i < productos.length - 1 ? () => mueve(i, 1) : undefined}
              ocupado={accion.pendiente}
            />
          ))}
        </ul>
      )}
      <AvisosCarta error={accion.error} hecho={null} aviso={null} />
    </section>
  );
}

function FilaProducto({
  producto,
  categorias,
  sectores,
  copy,
  zonaHoraria,
  puedeEditar,
  puedeDisponibilidad,
  alSubir,
  alBajar,
  ocupado,
}: {
  producto: Producto;
  categorias: Doc<"categories">[];
  sectores: Doc<"productionSectors">[];
  copy: BarCopy;
  zonaHoraria: string;
  puedeEditar: boolean;
  puedeDisponibilidad: boolean;
  alSubir?: () => void;
  alBajar?: () => void;
  ocupado: boolean;
}) {
  const textos = copy.carta;
  const t = textos.productos;
  const d = textos.disponibilidad;
  const setActivo = useMutation(api.products.setActivo);
  const marcarAgotado = useMutation(api.disponibilidad.marcarAgotado);
  const marcarDisponible = useMutation(api.disponibilidad.marcarDisponible);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const [editando, setEditando] = useState(false);
  const [verVariantes, setVerVariantes] = useState(false);
  const id = producto._id;
  const nombresSectores = producto.sectores
    .map((s) => sectores.find((x) => x._id === s)?.nombre)
    .filter((n): n is string => n !== undefined);
  const estado = etiquetaDisponibilidad(producto, zonaHoraria, {
    disponible: d.estadoDisponible,
    agotadoHasta: d.estadoAgotadoHasta,
    hastaNuevoAviso: d.estadoHastaNuevoAviso,
  });

  return (
    <li className="flex flex-col gap-2 border-b border-rule py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-48 flex-1">
          <p className={`font-semibold ${producto.activo ? "" : "text-text-muted"}`}>
            {producto.nombre}
            {!producto.activo && <span className="ml-2 text-sm font-normal">· {t.inactivo}</span>}
          </p>
          <p className="text-sm text-text-muted">
            {producto.etiquetas.map((e) => t.etiquetas[e as Etiqueta] ?? e).join(" · ")}
            {producto.etiquetas.length > 0 && " · "}
            {sinSector(producto) ? (
              <span className="font-semibold text-danger">⚠ {t.sinSectores}</span>
            ) : (
              nombresSectores.join(", ")
            )}
          </p>
        </div>
        <p className="cifras text-lg font-bold">{formatearPesos(producto.precio)}</p>
        <p
          className={`rounded-full border px-3 py-1 text-sm font-semibold ${producto.disponible ? "border-rule" : "border-danger text-danger"}`}
        >
          {estado}
        </p>
        {puedeEditar && (
          <>
            <button
              type="button"
              className={botonIcono}
              disabled={!alSubir || ocupado}
              aria-label={rellenar(t.subirA, { nombre: producto.nombre })}
              onClick={alSubir}
            >
              ↑
            </button>
            <button
              type="button"
              className={botonIcono}
              disabled={!alBajar || ocupado}
              aria-label={rellenar(t.bajarA, { nombre: producto.nombre })}
              onClick={alBajar}
            >
              ↓
            </button>
          </>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {puedeDisponibilidad && (
          <>
            <button
              type="button"
              className={botonSecundario}
              disabled={accion.pendiente || producto.disponible}
              onClick={() => accion.correr(() => marcarDisponible({ productId: id }), d.hecho.disponible)}
            >
              {d.disponible}
            </button>
            <button
              type="button"
              className={botonSecundario}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => marcarAgotado({ productId: id, hastaNuevoAviso: false }), d.hecho.agotado)}
            >
              {d.agotadoHoy}
            </button>
            <button
              type="button"
              className={botonSecundario}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => marcarAgotado({ productId: id, hastaNuevoAviso: true }), d.hecho.agotado)}
            >
              {d.hastaNuevoAviso}
            </button>
          </>
        )}
        {puedeEditar && (
          <>
            <button
              type="button"
              className={botonSecundario}
              aria-expanded={editando}
              aria-label={rellenar(t.editarA, { nombre: producto.nombre })}
              onClick={() => setEditando((v) => !v)}
            >
              {textos.comunes.editar}
            </button>
            <button
              type="button"
              className={botonSecundario}
              disabled={accion.pendiente}
              onClick={() =>
                accion.correr(
                  () => setActivo({ productId: id, activo: !producto.activo }),
                  producto.activo ? t.hecho.desactivado : t.hecho.activado,
                )
              }
            >
              {producto.activo ? t.desactivar : t.activar}
            </button>
          </>
        )}
        <button
          type="button"
          className={botonSecundario}
          aria-expanded={verVariantes}
          onClick={() => setVerVariantes((v) => !v)}
        >
          {textos.variantes.abrir}
        </button>
      </div>

      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />

      {editando && puedeEditar && (
        <div className={`${tarjeta} flex flex-col gap-4`}>
          <FotoProducto producto={producto} copy={copy} />
          <FormularioProducto
            producto={producto}
            copy={copy}
            categorias={categorias}
            sectores={sectores}
            categoriaInicial={producto.categoryId}
            onListo={() => setEditando(false)}
          />
          <Eliminar producto={producto} copy={copy} />
        </div>
      )}
      {verVariantes && <Variantes producto={producto} copy={copy} puedeEditar={puedeEditar} />}
    </li>
  );
}

function FormularioProducto({
  producto,
  copy,
  categorias,
  sectores,
  categoriaInicial,
  onListo,
}: {
  producto?: Producto;
  copy: BarCopy;
  categorias: Doc<"categories">[];
  sectores: Doc<"productionSectors">[];
  categoriaInicial: Id<"categories">;
  onListo: () => void;
}) {
  const textos = copy.carta;
  const t = textos.productos;
  const f = t.form;
  const crear = useMutation(api.products.crear);
  const actualizar = useMutation(api.products.actualizar);
  const setActivo = useMutation(api.products.setActivo);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  // S14: la versión que la persona vio al abrir el formulario, no la que llega después.
  const [versionVista] = useState(producto?.version ?? 0);
  const [nombre, setNombre] = useState(producto?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? "");
  const [precio, setPrecio] = useState(producto ? centavosATexto(producto.precio) : "");
  const [categoryId, setCategoryId] = useState<Id<"categories">>(categoriaInicial);
  const [etiquetas, setEtiquetas] = useState<string[]>(producto?.etiquetas ?? []);
  const [sectoresElegidos, setSectoresElegidos] = useState<Id<"productionSectors">[]>(producto?.sectores ?? []);
  const [activo, setActivoForm] = useState(producto?.activo ?? true);
  const [precioMal, setPrecioMal] = useState(false);

  function alternar<T>(lista: T[], valor: T): T[] {
    return lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor];
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const centavos = parsearPesos(precio);
    if (centavos === null || centavos <= 0) {
      setPrecioMal(true);
      return;
    }
    setPrecioMal(false);
    // S11: un plato nuevo no se guarda sin sector; uno viejo sin sector puede seguir guardándose igual.
    if (sectoresElegidos.length === 0 && (!producto || !sinSector(producto))) {
      accion.fallar(SECTOR_OBLIGATORIO_MSG);
      return;
    }
    const base = { nombre, descripcion, precio: centavos, etiquetas, sectores: sectoresElegidos };
    const r = producto
      ? await accion.correr(async () => {
          const res = await actualizar({ productId: producto._id, versionVista, categoryId, ...base });
          if (activo !== producto.activo) await setActivo({ productId: producto._id, activo });
          return res;
        }, t.hecho.guardado)
      : await accion.correr(async () => {
          const res = await crear({ categoryId, ...base, descripcion: descripcion.trim() === "" ? undefined : descripcion });
          if (!activo) await setActivo({ productId: res.id, activo: false });
          return res;
        }, t.hecho.creado);
    if (r.ok && !(typeof r.valor === "object" && r.valor !== null && "sobrescribio" in r.valor && r.valor.sobrescribio)) {
      onListo();
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" aria-label={producto ? rellenar(f.tituloEditar, { nombre: producto.nombre }) : f.tituloNuevo}>
      <h3 className="text-lg font-bold">{producto ? rellenar(f.tituloEditar, { nombre: producto.nombre }) : f.tituloNuevo}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={etiqueta}>
          {f.nombre}
          <input className={campo} value={nombre} maxLength={100} required onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {f.precio}
          <input
            className={`${campo} cifras`}
            inputMode="decimal"
            value={precio}
            aria-invalid={precioMal}
            aria-describedby="precio-ayuda"
            required
            onChange={(e) => setPrecio(e.target.value)}
          />
          <span id="precio-ayuda" className={`font-normal ${precioMal ? "text-danger" : ""}`} role={precioMal ? "alert" : undefined}>
            {precioMal ? f.precioInvalido : f.precioAyuda}
          </span>
        </label>
        <label className={`${etiqueta} sm:col-span-2`}>
          {f.descripcion}
          <textarea className={`${campo} py-2`} rows={2} maxLength={1000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {f.categoria}
          <select className={campo} value={categoryId} onChange={(e) => setCategoryId(e.target.value as Id<"categories">)}>
            {categorias.map((c) => (
              <option key={c._id} value={c._id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-12 items-center gap-3 self-end font-semibold">
          <input type="checkbox" className="size-5 accent-primary" checked={activo} onChange={(e) => setActivoForm(e.target.checked)} />
          {f.activo}
        </label>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold text-text-muted">{f.etiquetas}</legend>
        <div className="flex flex-wrap gap-x-6">
          {ETIQUETAS.map((e) => (
            <label key={e} className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={etiquetas.includes(e)}
                onChange={() => setEtiquetas((l) => alternar(l, e))}
              />
              {t.etiquetas[e]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold text-text-muted">{f.sectores}</legend>
        <div className="flex flex-wrap gap-x-6">
          {sectores.map((s) => (
            <label key={s._id} className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={sectoresElegidos.includes(s._id)}
                onChange={() => setSectoresElegidos((l) => alternar(l, s._id))}
              />
              <span className="capitalize">{s.nombre}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
          {producto ? textos.comunes.guardar : f.crear}
        </button>
        <button type="button" className={botonSecundario} onClick={onListo}>
          {textos.comunes.cancelar}
        </button>
      </div>
    </form>
  );
}

/** R4: con ventas el servidor responde CONFLICT; se explica y se ofrece desactivar. */
function Eliminar({ producto, copy }: { producto: Producto; copy: BarCopy }) {
  const textos = copy.carta;
  const t = textos.productos;
  const eliminar = useMutation(api.products.eliminar);
  const setActivo = useMutation(api.products.setActivo);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const [confirmando, setConfirmando] = useState(false);
  const [conVentas, setConVentas] = useState(false);

  if (!confirmando) {
    return (
      <div>
        <button type="button" className={botonPeligro} onClick={() => setConfirmando(true)}>
          {textos.comunes.eliminar}
        </button>
      </div>
    );
  }
  const pregunta = rellenar(t.confirmarEliminar.pregunta, { nombre: producto.nombre });
  return (
    <div role="alertdialog" aria-label={pregunta} className={`${tarjeta} flex flex-col gap-3`}>
      <p className="font-bold">{pregunta}</p>
      {conVentas ? (
        <p role="alert" className="font-semibold text-danger">
          {t.conVentas}
        </p>
      ) : (
        <p className="text-text-muted">{t.confirmarEliminar.aviso}</p>
      )}
      <AvisosCarta error={conVentas ? null : accion.error} hecho={accion.hecho} aviso={null} />
      <div className="flex flex-wrap gap-2">
        {conVentas ? (
          producto.activo && (
            <button
              type="button"
              className={botonPrincipal}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => setActivo({ productId: producto._id, activo: false }), t.hecho.desactivado)}
            >
              {t.desactivar}
            </button>
          )
        ) : (
          <button
            type="button"
            className={botonPeligro}
            disabled={accion.pendiente}
            onClick={async () => {
              const r = await accion.correr(() => eliminar({ productId: producto._id }), t.hecho.eliminado);
              if (!r.ok && r.codigo === "CONFLICT") setConVentas(true);
            }}
          >
            {t.confirmarEliminar.si}
          </button>
        )}
        <button type="button" className={botonSecundario} onClick={() => setConfirmando(false)}>
          {textos.comunes.cancelar}
        </button>
      </div>
    </div>
  );
}
