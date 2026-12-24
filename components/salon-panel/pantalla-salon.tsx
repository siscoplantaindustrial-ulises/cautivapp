"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent, type ReactNode } from "react";
import type { MensajesApi } from "@/bars";
import { textosSalon } from "@/bars/la-cautiva/textos-salon";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import {
  botonFila,
  botonTextoPeligro,
  EncabezadoPanel,
  EncabezadoSeccion,
  Estado,
  filaPanel,
  PanelLateral,
  pantallaPanel,
  PestanasVista,
  PiePanel,
  Ventana,
} from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { agruparPorSector, parsearNumeros } from "@/lib/salon-panel/salon";
import { HojaQr } from "./hoja-qr";
import { ImpresoraCocina } from "./impresora-cocina";
import { LlamadorFisico } from "./llamador-fisico";

type Sector = FunctionReturnType<typeof api.salon.sectores>[number];
type Mesa = FunctionReturnType<typeof api.salon.mesas>[number];
type Vista = "mesas" | "sectores" | "qr" | "equipos";

/** eliminar-entidades: textos del botón "Eliminar" y su confirmación (sectores y mesas). */
const TEXTO_ELIMINAR = {
  boton: "Eliminar",
  si: "Sí, eliminar",
  volver: "Volver",
  sector: "¿Eliminar este sector? Va a dejar de aparecer en el panel.",
  mesa: "¿Eliminar esta mesa? Va a dejar de aparecer y se borran sus controles del llamador. El historial se conserva.",
  sectorHecho: "Sector eliminado.",
  mesaHecho: "Mesa eliminada.",
} as const;

/** `/panel/salon` (mesas-y-sesiones S1): mesas a la vista; sectores, hoja de QR y equipos en sus vistas. */
export function PantallaSalon({ mensajes }: { mensajes: MensajesApi }) {
  const sectores = useQuery(api.salon.sectores, {});
  const mesas = useQuery(api.salon.mesas, {});
  const puedeEditar = useAcceso()?.permisos.includes("settings.manage") ?? false;
  const t = textosSalon;
  const [vista, setVista] = useState<Vista>("mesas");
  /** Id de la mesa o el sector abierto, o "nuevo" para el alta de la vista actual. */
  const [abierto, setAbierto] = useState<string | null>(null);
  /** Avisos de lo que cierra su panel al terminar. */
  const [hecho, setHecho] = useState<string | null>(null);

  const cargando = sectores === undefined || mesas === undefined;
  const mesa = vista === "mesas" ? mesas?.find((m) => m._id === abierto) : undefined;
  const sector = vista === "sectores" ? sectores?.find((s) => s._id === abierto) : undefined;
  const abrir = (id: string) => {
    setHecho(null);
    setAbierto(id);
  };
  const cerrar = () => setAbierto(null);
  const vistas: { valor: Vista; texto: string }[] = [
    { valor: "mesas", texto: t.mesas.titulo },
    { valor: "sectores", texto: t.sectores.titulo },
    { valor: "qr", texto: t.qr.titulo },
    ...(puedeEditar ? [{ valor: "equipos" as const, texto: t.equipos }] : []),
  ];

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={t.titulo} nota={puedeEditar ? undefined : t.soloLectura}>
        {puedeEditar && !cargando && (vista === "mesas" || vista === "sectores") && (
          <button type="button" className={`${botonPrincipal} w-full sm:w-auto`} onClick={() => abrir("nuevo")}>
            {vista === "mesas" ? t.mesas.crear : t.sectores.crear}
          </button>
        )}
      </EncabezadoPanel>
      {cargando ? (
        <p role="status" className="text-text-muted print:hidden">
          {t.cargando}
        </p>
      ) : (
        <>
          <PestanasVista
            etiqueta={t.vistas}
            opciones={vistas}
            valor={vista}
            onCambio={(v) => {
              setHecho(null);
              setAbierto(null);
              setVista(v);
            }}
          />
          {hecho && (
            <div className="print:hidden">
              <Avisos error={null} hecho={hecho} />
            </div>
          )}
          {vista === "mesas" && <ListaMesas mesas={mesas} puedeEditar={puedeEditar} onAbrir={abrir} />}
          {vista === "sectores" && <ListaSectores sectores={sectores} puedeEditar={puedeEditar} onAbrir={abrir} />}
          {/* La hoja queda montada: imprimir desde el navegador sale igual en cualquier vista. */}
          <div className={vista === "qr" ? "" : "hidden print:block"}>
            <HojaQr mesas={mesas.filter((m) => m.activa)} />
          </div>
          {/* Montado aunque no se vea: no se pierde un secreto recién generado al cambiar de vista. */}
          {puedeEditar && (
            <div className={vista === "equipos" ? "flex flex-col gap-10 print:hidden" : "hidden"}>
              <ImpresoraCocina mensajes={mensajes} />
              <LlamadorFisico />
            </div>
          )}
          {puedeEditar && mesa && (
            <PanelMesa key={mesa._id} mesa={mesa} sectores={sectores} mensajes={mensajes} alCerrar={cerrar} alHecho={setHecho} />
          )}
          {puedeEditar && sector && (
            <PanelSector key={sector._id} sector={sector} mensajes={mensajes} alCerrar={cerrar} alHecho={setHecho} />
          )}
          {puedeEditar && abierto === "nuevo" && vista === "mesas" && (
            <AltaMesas sectores={sectores} mensajes={mensajes} alCerrar={cerrar} alHecho={setHecho} />
          )}
          {puedeEditar && abierto === "nuevo" && vista === "sectores" && <AltaSector mensajes={mensajes} alCerrar={cerrar} alHecho={setHecho} />}
        </>
      )}
    </div>
  );
}

function ListaMesas({ mesas, puedeEditar, onAbrir }: { mesas: Mesa[]; puedeEditar: boolean; onAbrir: (id: string) => void }) {
  const t = textosSalon.mesas;
  if (mesas.length === 0) return <p className="text-text-muted print:hidden">{t.vacio}</p>;
  return (
    <div className="flex flex-col gap-6 print:hidden">
      {agruparPorSector(mesas).map((g) => (
        <section key={g.sector ?? "sin-sector"} className="flex flex-col">
          <EncabezadoSeccion titulo={g.sector ?? t.sinSector} />
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3">
            {g.mesas.map((m) => {
              const contenido = (
                <>
                  <span className={`cartel cifras text-3xl ${m.activa ? "" : "text-text-muted"}`}>
                    <span className="sr-only">{t.mesa} </span>
                    {m.numero}
                  </span>
                  <Estado tono={m.estado === "ocupada" ? "atento" : "apagado"}>
                    {m.estado === "ocupada" ? t.ocupada : m.activa ? t.libre : t.inactiva}
                  </Estado>
                </>
              );
              return (
                <li key={m._id} className={filaPanel}>
                  {puedeEditar ? (
                    <button type="button" className={`${botonFila} flex w-full flex-col items-start`} onClick={() => onAbrir(m._id)}>
                      {contenido}
                    </button>
                  ) : (
                    <div className="flex flex-col items-start">{contenido}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ListaSectores({ sectores, puedeEditar, onAbrir }: { sectores: Sector[]; puedeEditar: boolean; onAbrir: (id: string) => void }) {
  const t = textosSalon.sectores;
  if (sectores.length === 0) return <p className="text-text-muted print:hidden">{t.vacio}</p>;
  return (
    <ul className="flex flex-col print:hidden">
      {sectores.map((s) => (
        <li key={s._id} className={`${filaPanel} flex min-h-14 items-center gap-3`}>
          {puedeEditar ? (
            <button type="button" className={`${botonFila} flex-1 font-semibold`} onClick={() => onAbrir(s._id)}>
              {s.nombre}
            </button>
          ) : (
            <span className="min-w-0 flex-1 font-semibold">{s.nombre}</span>
          )}
          {!s.activo && <Estado tono="apagado">{t.inactivo}</Estado>}
        </li>
      ))}
    </ul>
  );
}

interface Cierre {
  mensajes: MensajesApi;
  alCerrar: () => void;
  alHecho: (mensaje: string) => void;
}

/** Panel lateral de una mesa o un sector: sus datos, activar o desactivar y eliminar. */
function PanelEdicion({
  titulo,
  detalle,
  mensajes,
  alCerrar,
  alHecho,
  guardar,
  alternar,
  eliminar,
  children,
}: Cierre & {
  titulo: string;
  detalle?: ReactNode;
  guardar: { correr: () => Promise<unknown>; hecho: string };
  alternar: { texto: string; correr: () => Promise<unknown>; hecho: string };
  eliminar: { pregunta: string; correr: () => Promise<unknown>; hecho: string };
  children: ReactNode;
}) {
  const accion = useAccion(mensajes);
  const [confirmando, setConfirmando] = useState(false);
  // Con algo en curso no se cierra: el error se perdería.
  const cerrar = () => {
    if (!accion.pendiente) alCerrar();
  };

  async function correrYCerrar({ correr, hecho }: { correr: () => Promise<unknown>; hecho: string }) {
    if (!(await accion.correr(correr, hecho))) return;
    alHecho(hecho);
    alCerrar();
  }

  return (
    <>
      <PanelLateral titulo={titulo} cerrar={textosSalon.cerrar} alCerrar={cerrar}>
        <form
          className="flex flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            void correrYCerrar(guardar);
          }}
        >
          <div className="flex flex-col gap-5 p-5">
            {detalle}
            {children}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4">
              <button
                type="button"
                className={botonSecundario}
                disabled={accion.pendiente}
                onClick={() => void accion.correr(alternar.correr, alternar.hecho)}
              >
                {alternar.texto}
              </button>
              <button type="button" className={botonTextoPeligro} disabled={accion.pendiente} onClick={() => setConfirmando(true)}>
                {TEXTO_ELIMINAR.boton}
              </button>
            </div>
          </div>
          <PiePanel avisos={confirmando ? null : <Avisos error={accion.error} hecho={accion.hecho} />}>
            <button type="button" className={botonSecundario} onClick={cerrar}>
              {textosSalon.cancelar}
            </button>
            <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
              {textosSalon.guardar}
            </button>
          </PiePanel>
        </form>
      </PanelLateral>
      {/* Hermana del panel, no hija: si no, Esc en la ventana cerraría los dos. */}
      {confirmando && (
        <Ventana titulo={titulo} alCerrar={() => !accion.pendiente && setConfirmando(false)}>
          <p>{eliminar.pregunta}</p>
          <Avisos error={accion.error} hecho={null} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={botonSecundario} disabled={accion.pendiente} onClick={() => setConfirmando(false)}>
              {TEXTO_ELIMINAR.volver}
            </button>
            <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => void correrYCerrar(eliminar)}>
              {TEXTO_ELIMINAR.si}
            </button>
          </div>
        </Ventana>
      )}
    </>
  );
}

function PanelMesa({ mesa, sectores, ...cierre }: Cierre & { mesa: Mesa; sectores: Sector[] }) {
  const t = textosSalon.mesas;
  const actualizar = useMutation(api.salon.actualizarMesa);
  const setActiva = useMutation(api.salon.setMesaActiva);
  const eliminar = useMutation(api.salon.eliminarMesa);
  const [numero, setNumero] = useState(String(mesa.numero));
  const [sectorId, setSectorId] = useState<string>(mesa.sectorId ?? "");
  return (
    <PanelEdicion
      {...cierre}
      titulo={`${t.mesa} ${mesa.numero}`}
      detalle={
        <p className="flex gap-4">
          <Estado tono={mesa.estado === "ocupada" ? "atento" : "apagado"}>{mesa.estado === "ocupada" ? t.ocupada : t.libre}</Estado>
          {!mesa.activa && <Estado tono="apagado">{t.inactiva}</Estado>}
        </p>
      }
      guardar={{
        correr: () =>
          actualizar({ mesaId: mesa._id, numero: Number(numero), sectorId: sectorId === "" ? null : (sectorId as Id<"salonSectors">) }),
        hecho: t.guardada,
      }}
      alternar={{
        texto: mesa.activa ? t.desactivar : t.activar,
        correr: () => setActiva({ mesaId: mesa._id, activa: !mesa.activa }),
        hecho: mesa.activa ? t.desactivada : t.activada,
      }}
      eliminar={{ pregunta: TEXTO_ELIMINAR.mesa, correr: () => eliminar({ mesaId: mesa._id }), hecho: TEXTO_ELIMINAR.mesaHecho }}
    >
      <label className={etiqueta}>
        {t.numero}
        <input className={campo} inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} required />
      </label>
      {/* The current sector stays selectable even if it was deactivated. */}
      <SelectorSector valor={sectorId} onChange={setSectorId} sectores={sectores.filter((s) => s.activo || s._id === mesa.sectorId)} />
    </PanelEdicion>
  );
}

function PanelSector({ sector, ...cierre }: Cierre & { sector: Sector }) {
  const t = textosSalon.sectores;
  const actualizar = useMutation(api.salon.actualizarSector);
  const eliminar = useMutation(api.salon.eliminarSector);
  const [nombre, setNombre] = useState(sector.nombre);
  return (
    <PanelEdicion
      {...cierre}
      titulo={sector.nombre}
      detalle={!sector.activo && <Estado tono="apagado">{t.inactivo}</Estado>}
      guardar={{ correr: () => actualizar({ sectorId: sector._id, nombre }), hecho: t.guardado }}
      alternar={{
        texto: sector.activo ? t.desactivar : t.activar,
        correr: () => actualizar({ sectorId: sector._id, activo: !sector.activo }),
        hecho: t.guardado,
      }}
      eliminar={{ pregunta: TEXTO_ELIMINAR.sector, correr: () => eliminar({ sectorId: sector._id }), hecho: TEXTO_ELIMINAR.sectorHecho }}
    >
      <label className={etiqueta}>
        {t.nombre}
        <input className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} required />
      </label>
    </PanelEdicion>
  );
}

function AltaMesas({ sectores, mensajes, alCerrar, alHecho }: Cierre & { sectores: Sector[] }) {
  const t = textosSalon.mesas;
  const crear = useMutation(api.salon.crearMesas);
  const accion = useAccion(mensajes);
  const [texto, setTexto] = useState("");
  const [sectorId, setSectorId] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const cerrar = () => {
    if (!accion.pendiente) alCerrar();
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = parsearNumeros(texto);
    if (!r.ok) {
      setErrorLocal(r.error);
      return;
    }
    setErrorLocal(null);
    const ok = await accion.correr(
      () => crear({ numeros: r.numeros, ...(sectorId !== "" ? { sectorId: sectorId as Id<"salonSectors"> } : {}) }),
      t.creadas,
    );
    if (!ok) return;
    alHecho(t.creadas);
    alCerrar();
  }

  return (
    <PanelLateral titulo={t.crear} cerrar={textosSalon.cerrar} alCerrar={cerrar}>
      <form onSubmit={enviar} className="flex flex-1 flex-col">
        <div className="flex flex-col gap-5 p-5">
          <label className={etiqueta}>
            {t.numeros}
            <input className={campo} value={texto} onChange={(e) => setTexto(e.target.value)} required autoFocus />
          </label>
          <SelectorSector valor={sectorId} onChange={setSectorId} sectores={sectores.filter((s) => s.activo)} />
        </div>
        <PiePanel avisos={<Avisos error={errorLocal ?? accion.error} hecho={null} />}>
          <button type="button" className={botonSecundario} onClick={cerrar}>
            {textosSalon.cancelar}
          </button>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            {t.crear}
          </button>
        </PiePanel>
      </form>
    </PanelLateral>
  );
}

function AltaSector({ mensajes, alCerrar, alHecho }: Cierre) {
  const t = textosSalon.sectores;
  const crear = useMutation(api.salon.crearSector);
  const accion = useAccion(mensajes);
  const [nombre, setNombre] = useState("");
  const cerrar = () => {
    if (!accion.pendiente) alCerrar();
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!(await accion.correr(() => crear({ nombre }), t.creado))) return;
    alHecho(t.creado);
    alCerrar();
  }

  return (
    <Ventana titulo={t.crear} alCerrar={cerrar}>
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <label className={etiqueta}>
          {t.nombre}
          <input className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
        </label>
        <Avisos error={accion.error} hecho={null} />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={cerrar}>
            {textosSalon.cancelar}
          </button>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            {t.crear}
          </button>
        </div>
      </form>
    </Ventana>
  );
}

function SelectorSector({ valor, onChange, sectores }: { valor: string; onChange: (v: string) => void; sectores: Sector[] }) {
  return (
    <label className={etiqueta}>
      {textosSalon.mesas.sector}
      <select className={campo} value={valor} onChange={(e) => onChange(e.target.value)}>
        <option value="">{textosSalon.mesas.sinSector}</option>
        {sectores.map((s) => (
          <option key={s._id} value={s._id}>
            {s.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}
