"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { centavosATexto, formatearPesos, parsearPesos } from "@/lib/carta/dinero";
import type { Producto } from "./tipos";
import { AvisosCarta, useAccionCarta } from "./use-accion-carta";

type Grupo = NonNullable<ReturnType<typeof useGrupos>>[number];
type Opcion = Grupo["opciones"][number];

function useGrupos(productId: Id<"products">) {
  return useQuery(api.modifiers.listarPorProducto, { productId });
}

const entero = (texto: string): number | null => (/^\d+$/.test(texto.trim()) ? Number(texto) : null);
const minMaxValido = (min: number | null, max: number | null) =>
  min !== null && max !== null && min >= 0 && max >= 1 && min <= max;

/** Grupos de variantes (nombre, obligatorio, mínimo, máximo) y sus opciones (nombre, adicional ≥ 0, activa). */
export function Variantes({ producto, copy, puedeEditar }: { producto: Producto; copy: BarCopy; puedeEditar: boolean }) {
  const t = copy.carta.variantes;
  const grupos = useGrupos(producto._id);
  return (
    <section aria-label={`${t.titulo}: ${producto.nombre}`} className="flex flex-col gap-4">
      {grupos === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : (
        <>
          {grupos.length === 0 && <p className="text-text-muted">{t.vacio}</p>}
          {grupos.map((g) => (
            <FichaGrupo key={g._id} grupo={g} copy={copy} puedeEditar={puedeEditar} />
          ))}
        </>
      )}
      {puedeEditar && <NuevoGrupo productId={producto._id} copy={copy} />}
    </section>
  );
}

function NuevoGrupo({ productId, copy }: { productId: Id<"products">; copy: BarCopy }) {
  const t = copy.carta.variantes;
  const crear = useMutation(api.modifiers.crearGrupo);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  const [nombre, setNombre] = useState("");
  const [obligatorio, setObligatorio] = useState(false);
  const [minimo, setMinimo] = useState("0");
  const [maximo, setMaximo] = useState("1");
  const [abierto, setAbierto] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const min = entero(minimo);
    const max = entero(maximo);
    if (!minMaxValido(min, max)) return accion.fallar(t.numeroInvalido);
    const r = await accion.correr(
      () => crear({ productId, nombre, obligatorio, minimo: min!, maximo: max! }),
      t.hecho.grupoCreado,
    );
    if (r.ok) {
      setNombre("");
      setObligatorio(false);
      setMinimo("0");
      setMaximo("1");
      setAbierto(false);
    }
  }

  if (!abierto) {
    return (
      <button type="button" className={botonSecundario} onClick={() => setAbierto(true)}>
        + {t.nuevoGrupo}
      </button>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3 rounded-xl border border-rule p-4" aria-label={t.nuevoGrupo}>
      <h4 className="font-bold">{t.nuevoGrupo}</h4>
      <CamposGrupo
        t={t}
        nombre={nombre}
        obligatorio={obligatorio}
        minimo={minimo}
        maximo={maximo}
        onNombre={setNombre}
        onObligatorio={setObligatorio}
        onMinimo={setMinimo}
        onMaximo={setMaximo}
      />
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={null} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
          {t.grupo.crear}
        </button>
        <button type="button" className={botonSecundario} onClick={() => setAbierto(false)}>
          {copy.carta.comunes.cancelar}
        </button>
      </div>
    </form>
  );
}

function CamposGrupo(props: {
  t: BarCopy["carta"]["variantes"];
  nombre: string;
  obligatorio: boolean;
  minimo: string;
  maximo: string;
  onNombre: (v: string) => void;
  onObligatorio: (v: boolean) => void;
  onMinimo: (v: string) => void;
  onMaximo: (v: string) => void;
}) {
  const { t } = props;
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className={`${etiqueta} col-span-2`}>
        {t.grupo.nombre}
        <input className={campo} value={props.nombre} maxLength={100} required onChange={(e) => props.onNombre(e.target.value)} />
      </label>
      <label className={etiqueta}>
        {t.grupo.minimo}
        <input className={`${campo} cifras`} inputMode="numeric" value={props.minimo} onChange={(e) => props.onMinimo(e.target.value)} />
      </label>
      <label className={etiqueta}>
        {t.grupo.maximo}
        <input className={`${campo} cifras`} inputMode="numeric" value={props.maximo} onChange={(e) => props.onMaximo(e.target.value)} />
      </label>
      <label className="flex min-h-12 items-center gap-3 font-semibold">
        <input type="checkbox" className="size-5 accent-primary" checked={props.obligatorio} onChange={(e) => props.onObligatorio(e.target.checked)} />
        {t.grupo.obligatorio}
      </label>
    </div>
  );
}

/** Un grupo se lee de un vistazo; los campos aparecen al tocar «Editar». */
function FichaGrupo({ grupo, copy, puedeEditar }: { grupo: Grupo; copy: BarCopy; puedeEditar: boolean }) {
  const t = copy.carta.variantes;
  const [editando, setEditando] = useState(false);
  const regla = `${grupo.obligatorio ? t.resumen.obligatorio : t.resumen.opcional} · ${rellenar(t.resumen.rango, { minimo: grupo.minimo, maximo: grupo.maximo })}`;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-rule p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold">{grupo.nombre}</h3>
          <p className="text-sm text-text-muted">{regla}</p>
        </div>
        {puedeEditar && (
          <button
            type="button"
            className="min-h-11 px-2 text-sm font-semibold text-primary"
            aria-expanded={editando}
            aria-label={editando ? undefined : rellenar(t.editarGrupo, { nombre: grupo.nombre })}
            onClick={() => setEditando((v) => !v)}
          >
            {editando ? t.listo : t.editar}
          </button>
        )}
      </div>
      {editando && puedeEditar ? (
        <GrupoEditor grupo={grupo} copy={copy} />
      ) : (
        <ul className="flex flex-col">
          {grupo.opciones.length === 0 && <li className="text-sm text-text-muted">{t.opcion.sinOpciones}</li>}
          {grupo.opciones.map((o) => (
            <li key={o._id} className="flex justify-between gap-3 border-t border-rule py-2 text-sm">
              <span className={o.activa ? "" : "text-text-muted"}>
                {o.nombre}
                {!o.activa && ` · ${t.inactiva}`}
              </span>
              <span className="cifras flex-none text-text-muted">
                {o.precioAdicional === 0 ? t.sinCargo : `+ ${formatearPesos(o.precioAdicional)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GrupoEditor({ grupo, copy }: { grupo: Grupo; copy: BarCopy }) {
  const t = copy.carta.variantes;
  const actualizar = useMutation(api.modifiers.actualizarGrupo);
  const eliminar = useMutation(api.modifiers.eliminarGrupo);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  // S14: versión desde la que se cargaron estos campos; tras guardar pasa a ser la nueva.
  const [versionVista, setVersionVista] = useState(grupo.version);
  const [nombre, setNombre] = useState(grupo.nombre);
  const [obligatorio, setObligatorio] = useState(grupo.obligatorio);
  const [minimo, setMinimo] = useState(String(grupo.minimo));
  const [maximo, setMaximo] = useState(String(grupo.maximo));
  const [borrando, setBorrando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const min = entero(minimo);
    const max = entero(maximo);
    if (!minMaxValido(min, max)) return accion.fallar(t.numeroInvalido);
    const r = await accion.correr(
      () => actualizar({ groupId: grupo._id, versionVista, nombre, obligatorio, minimo: min!, maximo: max! }),
      t.hecho.grupoGuardado,
    );
    if (r.ok) setVersionVista(r.valor.version);
  }

  const pregunta = rellenar(t.grupo.confirmarEliminar, { nombre: grupo.nombre });
  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-3">
      <form onSubmit={guardar} className="flex flex-col gap-3" aria-label={`${t.grupo.nombre}: ${grupo.nombre}`}>
        <CamposGrupo
          t={t}
          nombre={nombre}
          obligatorio={obligatorio}
          minimo={minimo}
          maximo={maximo}
          onNombre={setNombre}
          onObligatorio={setObligatorio}
          onMinimo={setMinimo}
          onMaximo={setMaximo}
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente || nombre.trim() === ""}>
            {copy.carta.comunes.guardar}
          </button>
          <button type="button" className={botonPeligro} onClick={() => setBorrando(true)}>
            {copy.carta.comunes.eliminar}
          </button>
        </div>
      </form>
      {borrando && (
        <div role="alertdialog" aria-label={pregunta} className="flex flex-col gap-3 rounded-xl border border-danger p-4">
          <p className="font-bold">{pregunta}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => eliminar({ groupId: grupo._id }), t.hecho.grupoEliminado)}
            >
              {copy.carta.comunes.eliminar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setBorrando(false)}>
              {copy.carta.comunes.cancelar}
            </button>
          </div>
        </div>
      )}
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />
      <ul className="flex flex-col border-t border-rule">
        {grupo.opciones.map((o) => (
          <OpcionEditor key={o._id} opcion={o} copy={copy} />
        ))}
      </ul>
      <NuevaOpcion groupId={grupo._id} copy={copy} />
    </div>
  );
}

function OpcionEditor({ opcion, copy }: { opcion: Opcion; copy: BarCopy }) {
  const t = copy.carta.variantes;
  const actualizar = useMutation(api.modifiers.actualizarOpcion);
  const setActiva = useMutation(api.modifiers.setOpcionActiva);
  const eliminar = useMutation(api.modifiers.eliminarOpcion);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  const [versionVista, setVersionVista] = useState(opcion.version);
  const [nombre, setNombre] = useState(opcion.nombre);
  const [adicional, setAdicional] = useState(centavosATexto(opcion.precioAdicional));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const centavos = parsearPesos(adicional);
    if (centavos === null) return accion.fallar(t.opcion.adicionalInvalido);
    const r = await accion.correr(
      () => actualizar({ optionId: opcion._id, versionVista, nombre, precioAdicional: centavos }),
      t.hecho.opcionGuardada,
    );
    if (r.ok) setVersionVista(r.valor.version);
  }

  return (
    <li className="flex flex-col gap-2 border-b border-rule py-2">
      <form onSubmit={guardar} className="flex flex-wrap items-end gap-2" aria-label={`${t.opcion.nombre}: ${opcion.nombre}`}>
        <label className={`${etiqueta} min-w-40 flex-1`}>
          {t.opcion.nombre}
          <input className={campo} value={nombre} maxLength={100} required onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={`${etiqueta} w-40`}>
          {t.opcion.precioAdicional}
          <input className={`${campo} cifras`} inputMode="decimal" value={adicional} onChange={(e) => setAdicional(e.target.value)} />
        </label>
        <label className="flex min-h-12 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={opcion.activa}
            disabled={accion.pendiente}
            onChange={(e) => accion.correr(() => setActiva({ optionId: opcion._id, activa: e.target.checked }), t.hecho.opcionGuardada)}
          />
          {t.opcion.activa}
        </label>
        <button type="submit" className={botonSecundario} disabled={accion.pendiente || nombre.trim() === ""}>
          {copy.carta.comunes.guardar}
        </button>
        <button
          type="button"
          className={botonPeligro}
          disabled={accion.pendiente}
          onClick={() => accion.correr(() => eliminar({ optionId: opcion._id }), t.hecho.opcionEliminada)}
        >
          {copy.carta.comunes.eliminar}
        </button>
      </form>
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={accion.aviso} />
    </li>
  );
}

function NuevaOpcion({ groupId, copy }: { groupId: Id<"modifierGroups">; copy: BarCopy }) {
  const t = copy.carta.variantes;
  const crear = useMutation(api.modifiers.crearOpcion);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);
  const [nombre, setNombre] = useState("");
  const [adicional, setAdicional] = useState("0");

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const centavos = parsearPesos(adicional);
    if (centavos === null) return accion.fallar(t.opcion.adicionalInvalido);
    const r = await accion.correr(() => crear({ groupId, nombre, precioAdicional: centavos }), t.hecho.opcionCreada);
    if (r.ok) {
      setNombre("");
      setAdicional("0");
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-2" aria-label={t.opcion.agregar}>
      <div className="flex flex-wrap items-end gap-2">
        <label className={`${etiqueta} min-w-40 flex-1`}>
          {t.opcion.nombre}
          <input className={campo} value={nombre} maxLength={100} required onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={`${etiqueta} w-40`}>
          {t.opcion.precioAdicional}
          <input className={`${campo} cifras`} inputMode="decimal" value={adicional} onChange={(e) => setAdicional(e.target.value)} />
        </label>
        <button type="submit" className={botonSecundario} disabled={accion.pendiente || nombre.trim() === ""}>
          {t.opcion.agregar}
        </button>
      </div>
      <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={null} />
    </form>
  );
}
