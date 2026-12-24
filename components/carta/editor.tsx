"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { ETIQUETAS, SECTOR_OBLIGATORIO_MSG } from "@/convex/_lib/carta";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { centavosATexto, parsearPesos } from "@/lib/carta/dinero";
import { sinSector } from "@/lib/carta/sectores";
import { Dialogo } from "./dialogo";
import { FotoProducto } from "./foto";
import type { Producto } from "./tipos";
import { AvisosCarta, useAccionCarta } from "./use-accion-carta";
import { Variantes } from "./variantes";

interface Props {
  /** Sin producto, es uno nuevo. */
  producto?: Producto;
  categorias: Doc<"categories">[];
  sectores: Doc<"productionSectors">[];
  categoriaInicial: Id<"categories">;
  copy: BarCopy;
  puedeEditar: boolean;
  onCerrar: () => void;
}

/** Panel lateral de un plato: datos (con `products.write`) y variantes. */
export function EditorProducto(props: Props) {
  const { producto, copy, puedeEditar, onCerrar } = props;
  const textos = copy.carta;
  const t = textos.productos;
  const [solapa, setSolapa] = useState<"datos" | "variantes">(puedeEditar ? "datos" : "variantes");
  const titulo = producto ? producto.nombre : t.form.tituloNuevo;
  const claseSolapa = (activa: boolean) =>
    `min-h-11 border-b-2 text-sm font-semibold ${activa ? "border-primary text-primary" : "border-transparent text-text-muted hover:text-text"}`;

  return (
    <Dialogo etiqueta={titulo} alCerrar={onCerrar} lateral>
      <div className="flex min-h-full flex-col">
        <div className="sticky top-0 z-20 border-b border-rule bg-bg px-5 pt-4">
          <div className="flex items-start gap-3">
            <h2 className="cartel mr-auto py-2 text-2xl">{titulo}</h2>
            <button
              type="button"
              className="flex size-11 flex-none items-center justify-center rounded-xl border border-rule"
              aria-label={textos.comunes.cerrar}
              onClick={onCerrar}
            >
              ✕
            </button>
          </div>
          {producto && puedeEditar && (
            <div className="flex gap-6">
              <button type="button" aria-pressed={solapa === "datos"} className={claseSolapa(solapa === "datos")} onClick={() => setSolapa("datos")}>
                {t.datos}
              </button>
              <button type="button" aria-pressed={solapa === "variantes"} className={claseSolapa(solapa === "variantes")} onClick={() => setSolapa("variantes")}>
                {textos.variantes.titulo}
              </button>
            </div>
          )}
        </div>
        {/* Las dos quedan montadas: cambiar de solapa no pierde lo que se venía escribiendo. */}
        {puedeEditar && (
          <div hidden={solapa !== "datos"} className={solapa === "datos" ? "flex flex-1 flex-col" : ""}>
            <FormularioProducto {...props} />
          </div>
        )}
        {producto && (
          <div hidden={solapa !== "variantes"} className="p-5">
            <Variantes producto={producto} copy={copy} puedeEditar={puedeEditar} />
          </div>
        )}
      </div>
    </Dialogo>
  );
}

function Fichas<T extends string>({
  leyenda,
  opciones,
  elegidas,
  onAlternar,
}: {
  leyenda: string;
  opciones: { valor: T; texto: string }[];
  elegidas: readonly T[];
  onAlternar: (valor: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-text-muted">{leyenda}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((o) => (
          <label
            key={o.valor}
            className="flex min-h-11 cursor-pointer items-center rounded-full border border-rule px-4 text-sm font-semibold text-text-muted has-checked:border-primary has-checked:bg-seleccion has-checked:text-on-seleccion has-focus-visible:ring-2 has-focus-visible:ring-primary"
          >
            <input type="checkbox" className="sr-only" checked={elegidas.includes(o.valor)} onChange={() => onAlternar(o.valor)} />
            {o.texto}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const alternar = <T,>(lista: T[], valor: T): T[] => (lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]);

function FormularioProducto({ producto, copy, categorias, sectores, categoriaInicial, onCerrar }: Props) {
  const textos = copy.carta;
  const t = textos.productos;
  const f = t.form;
  const crear = useMutation(api.products.crear);
  const actualizar = useMutation(api.products.actualizar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  // S14: la versión que la persona vio al abrir el formulario, no la que llega después.
  const [versionVista] = useState(producto?.version ?? 0);
  const [nombre, setNombre] = useState(producto?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? "");
  const [precio, setPrecio] = useState(producto ? centavosATexto(producto.precio) : "");
  const [categoryId, setCategoryId] = useState<Id<"categories">>(categoriaInicial);
  const [etiquetas, setEtiquetas] = useState<string[]>(producto?.etiquetas ?? []);
  const [sectoresElegidos, setSectoresElegidos] = useState<Id<"productionSectors">[]>(producto?.sectores ?? []);
  const [precioMal, setPrecioMal] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const centavos = parsearPesos(precio);
    if (centavos === null || centavos < 0) {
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
      ? await accion.correr(() => actualizar({ productId: producto._id, versionVista, categoryId, ...base }), t.hecho.guardado)
      : await accion.correr(
          () => crear({ categoryId, ...base, descripcion: descripcion.trim() === "" ? undefined : descripcion }),
          t.hecho.creado,
        );
    if (r.ok && !(typeof r.valor === "object" && r.valor !== null && "sobrescribio" in r.valor && r.valor.sobrescribio)) {
      onCerrar();
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-1 flex-col" aria-label={producto ? rellenar(f.tituloEditar, { nombre: producto.nombre }) : f.tituloNuevo}>
      <div className="flex flex-1 flex-col gap-5 p-5">
        {producto && <FotoProducto producto={producto} copy={copy} />}
        <label className={etiqueta}>
          {f.nombre}
          <input className={campo} value={nombre} maxLength={100} required onChange={(e) => setNombre(e.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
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
          <p id="precio-ayuda" className={`-mt-2 text-sm sm:col-span-2 ${precioMal ? "text-danger" : "text-text-muted"}`} role={precioMal ? "alert" : undefined}>
            {precioMal ? f.precioInvalido : f.precioAyuda}
          </p>
        </div>
        <label className={etiqueta}>
          {f.descripcion}
          <textarea className={`${campo} py-2`} rows={3} maxLength={1000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </label>
        <Fichas
          leyenda={f.sectores}
          opciones={sectores.map((s) => ({ valor: s._id, texto: s.nombre.charAt(0).toUpperCase() + s.nombre.slice(1) }))}
          elegidas={sectoresElegidos}
          onAlternar={(v) => setSectoresElegidos((l) => alternar(l, v))}
        />
        <Fichas
          leyenda={f.etiquetas}
          opciones={ETIQUETAS.map((e) => ({ valor: e as string, texto: t.etiquetas[e] }))}
          elegidas={etiquetas}
          onAlternar={(v) => setEtiquetas((l) => alternar(l, v))}
        />
        {producto && <Retirar producto={producto} copy={copy} />}
      </div>
      <div className="sticky bottom-0 z-20 flex flex-col gap-2 border-t border-rule bg-bg px-5 py-3">
        <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" className={botonSecundario} onClick={onCerrar}>
            {textos.comunes.cancelar}
          </button>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
            {producto ? textos.comunes.guardar : f.crear}
          </button>
        </div>
      </div>
    </form>
  );
}

/**
 * Ocultar o borrar, al final y aparte de Guardar. Con ventas el servidor oculta el borrado y conserva
 * el historial; el CONFLICT que queda es el de una promo viva (trae su mensaje).
 */
function Retirar({ producto, copy }: { producto: Producto; copy: BarCopy }) {
  const textos = copy.carta;
  const t = textos.productos;
  const setActivo = useMutation(api.products.setActivo);
  const eliminar = useMutation(api.products.eliminar);
  const accion = useAccionCarta(copy.erroresApi, textos.sobrescribio);
  const [confirmando, setConfirmando] = useState(false);
  const pregunta = rellenar(t.confirmarEliminar.pregunta, { nombre: producto.nombre });

  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-4">
      {confirmando ? (
        <div role="alertdialog" aria-label={pregunta} className="flex flex-col gap-3 rounded-xl border border-danger p-4">
          <p className="font-bold">{pregunta}</p>
          <p className="text-sm text-text-muted">{t.confirmarEliminar.aviso}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => eliminar({ productId: producto._id }), t.hecho.eliminado)}
            >
              {t.confirmarEliminar.si}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setConfirmando(false)}>
              {textos.comunes.cancelar}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className={botonSecundario}
            disabled={accion.pendiente}
            onClick={() =>
              accion.correr(
                () => setActivo({ productId: producto._id, activo: !producto.activo }),
                producto.activo ? t.hecho.desactivado : t.hecho.activado,
              )
            }
          >
            {producto.activo ? t.desactivar : t.activar}
          </button>
          <button type="button" className="min-h-12 px-2 font-semibold text-danger underline-offset-4 hover:underline" onClick={() => setConfirmando(true)}>
            {t.eliminar}
          </button>
        </div>
      )}
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={null} />
    </div>
  );
}
