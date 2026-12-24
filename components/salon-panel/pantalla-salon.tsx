"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { textosSalon } from "@/bars/la-cautiva/textos-salon";
import { useAcceso } from "@/components/acceso/contexto";
import { accionesDeFila, botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, insignia, insigniaAcento } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { agruparPorSector, parsearNumeros } from "@/lib/salon-panel/salon";
import { HojaQr } from "./hoja-qr";
import { ImpresoraCocina } from "./impresora-cocina";
import { LlamadorFisico } from "./llamador-fisico";

type Sector = FunctionReturnType<typeof api.salon.sectores>[number];
type Mesa = FunctionReturnType<typeof api.salon.mesas>[number];

/** `/panel/salon` (mesas-y-sesiones S1): sectores, mesas y hoja de QR. */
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

export function PantallaSalon({ mensajes }: { mensajes: MensajesApi }) {
  const sectores = useQuery(api.salon.sectores, {});
  const mesas = useQuery(api.salon.mesas, {});
  const puedeEditar = useAcceso()?.permisos.includes("settings.manage") ?? false;
  const t = textosSalon;

  return (
    <div className="flex flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-col gap-2 print:hidden">
        <h1 className="cartel text-4xl">{t.titulo}</h1>
        {!puedeEditar && <p className="text-text-muted">{t.soloLectura}</p>}
      </div>
      {sectores === undefined || mesas === undefined ? (
        <p role="status" className="text-text-muted print:hidden">
          {t.cargando}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-8 print:hidden">
            <SeccionSectores sectores={sectores} puedeEditar={puedeEditar} mensajes={mensajes} />
            <SeccionMesas mesas={mesas} sectores={sectores} puedeEditar={puedeEditar} mensajes={mensajes} />
          </div>
          <HojaQr mesas={mesas.filter((m) => m.activa)} />
          {puedeEditar && <ImpresoraCocina mensajes={mensajes} />}
          {puedeEditar && <LlamadorFisico />}
        </>
      )}
    </div>
  );
}

function SeccionSectores({ sectores, puedeEditar, mensajes }: { sectores: Sector[]; puedeEditar: boolean; mensajes: MensajesApi }) {
  const t = textosSalon.sectores;
  const crear = useMutation(api.salon.crearSector);
  const accion = useAccion(mensajes);
  const [nombre, setNombre] = useState("");
  return (
    <section className="flex flex-col gap-3">
      <h2 className="cartel text-2xl">{t.titulo}</h2>
      {sectores.length === 0 ? (
        <p className="text-text-muted">{t.vacio}</p>
      ) : (
        <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-[repeat(auto-fill,minmax(24rem,1fr))] lg:items-start lg:gap-3">
          {sectores.map((s) => (
            <FilaSector key={s._id} sector={s} puedeEditar={puedeEditar} mensajes={mensajes} />
          ))}
        </ul>
      )}
      {puedeEditar && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await accion.correr(() => crear({ nombre }), t.creado)) setNombre("");
          }}
        >
          <label className={`${etiqueta} min-w-60 flex-1`}>
            {t.nombre}
            <input className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          </label>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            {t.crear}
          </button>
        </form>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </section>
  );
}

function FilaSector({ sector, puedeEditar, mensajes }: { sector: Sector; puedeEditar: boolean; mensajes: MensajesApi }) {
  const t = textosSalon.sectores;
  const actualizar = useMutation(api.salon.actualizarSector);
  const eliminar = useMutation(api.salon.eliminarSector);
  const accion = useAccion(mensajes);
  const [confirmando, setConfirmando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(sector.nombre);
  return (
    <li className="papel flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center gap-3 lg:gap-2 lg:[&>button]:min-h-10 lg:[&>button]:px-3 lg:[&>button]:text-sm">
        {editando ? (
          <form
            className="flex flex-1 flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await accion.correr(() => actualizar({ sectorId: sector._id, nombre }), t.guardado)) setEditando(false);
            }}
          >
            <label className={`${etiqueta} min-w-48 flex-1`}>
              {t.nombre}
              <input className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} required />
            </label>
            <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
              {t.guardar}
            </button>
            <button
              type="button"
              className={botonSecundario}
              onClick={() => {
                setEditando(false);
                setNombre(sector.nombre);
              }}
            >
              {t.cancelar}
            </button>
          </form>
        ) : (
          <>
            <span className="flex-1 font-semibold">{sector.nombre}</span>
            {!sector.activo && <span className={insignia}>{t.inactivo}</span>}
            {puedeEditar && (
              <>
                <button type="button" className={botonSecundario} onClick={() => setEditando(true)}>
                  {t.editar}
                </button>
                <button
                  type="button"
                  className={botonSecundario}
                  disabled={accion.pendiente}
                  onClick={() => accion.correr(() => actualizar({ sectorId: sector._id, activo: !sector.activo }), t.guardado)}
                >
                  {sector.activo ? t.desactivar : t.activar}
                </button>
                {confirmando ? (
                  <>
                    <span className="font-semibold">{TEXTO_ELIMINAR.sector}</span>
                    <button
                      type="button"
                      className={botonPeligro}
                      disabled={accion.pendiente}
                      onClick={async () => {
                        if (await accion.correr(() => eliminar({ sectorId: sector._id }), TEXTO_ELIMINAR.sectorHecho)) setConfirmando(false);
                      }}
                    >
                      {TEXTO_ELIMINAR.si}
                    </button>
                    <button type="button" className={botonSecundario} onClick={() => setConfirmando(false)}>
                      {TEXTO_ELIMINAR.volver}
                    </button>
                  </>
                ) : (
                  <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setConfirmando(true)}>
                    {TEXTO_ELIMINAR.boton}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      <Avisos error={accion.error} hecho={null} />
    </li>
  );
}

function SeccionMesas({ mesas, sectores, puedeEditar, mensajes }: { mesas: Mesa[]; sectores: Sector[]; puedeEditar: boolean; mensajes: MensajesApi }) {
  const t = textosSalon.mesas;
  const crear = useMutation(api.salon.crearMesas);
  const accion = useAccion(mensajes);
  const [texto, setTexto] = useState("");
  const [sectorId, setSectorId] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const grupos = agruparPorSector(mesas);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="cartel text-2xl">{t.titulo}</h2>
      {mesas.length === 0 && <p className="text-text-muted">{t.vacio}</p>}
      {grupos.map((g) => (
        <div key={g.sector ?? "sin-sector"} className="flex flex-col gap-2">
          <h3 className="font-semibold text-text-muted">{g.sector ?? t.sinSector}</h3>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] lg:gap-3">
            {g.mesas.map((m) => (
              <FilaMesa key={m._id} mesa={m} sectores={sectores} puedeEditar={puedeEditar} mensajes={mensajes} />
            ))}
          </ul>
        </div>
      ))}
      {puedeEditar && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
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
            if (ok) setTexto("");
          }}
        >
          <label className={`${etiqueta} min-w-48`}>
            {t.numeros}
            <input className={campo} value={texto} onChange={(e) => setTexto(e.target.value)} required />
          </label>
          <SelectorSector valor={sectorId} onChange={setSectorId} sectores={sectores.filter((s) => s.activo)} />
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            {t.crear}
          </button>
        </form>
      )}
      {errorLocal && (
        <p role="alert" className="font-semibold text-danger">
          {errorLocal}
        </p>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </section>
  );
}

function SelectorSector({ valor, onChange, sectores }: { valor: string; onChange: (v: string) => void; sectores: Sector[] }) {
  return (
    <label className={`${etiqueta} min-w-40`}>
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

function FilaMesa({ mesa, sectores, puedeEditar, mensajes }: { mesa: Mesa; sectores: Sector[]; puedeEditar: boolean; mensajes: MensajesApi }) {
  const t = textosSalon.mesas;
  const actualizar = useMutation(api.salon.actualizarMesa);
  const setActiva = useMutation(api.salon.setMesaActiva);
  const eliminar = useMutation(api.salon.eliminarMesa);
  const accion = useAccion(mensajes);
  const [confirmando, setConfirmando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [numero, setNumero] = useState(String(mesa.numero));
  const [sectorId, setSectorId] = useState<string>(mesa.sectorId ?? "");
  // The current sector stays selectable even if it was deactivated.
  const opciones = sectores.filter((s) => s.activo || s._id === mesa.sectorId);
  return (
    <li className={`papel flex flex-col gap-2 p-3 ${mesa.activa ? "" : "opacity-70"}`}>
      {editando ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await accion.correr(
              () => actualizar({ mesaId: mesa._id, numero: Number(numero), sectorId: sectorId === "" ? null : (sectorId as Id<"salonSectors">) }),
              t.guardada,
            );
            if (ok) setEditando(false);
          }}
        >
          <label className={etiqueta}>
            {t.numero}
            <input className={campo} inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} required />
          </label>
          <SelectorSector valor={sectorId} onChange={setSectorId} sectores={opciones} />
          <div className="flex gap-2">
            <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
              {t.guardar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setEditando(false)}>
              {t.cancelar}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="cartel text-2xl">
              {t.mesa} {mesa.numero}
            </span>
            <span className={mesa.estado === "ocupada" ? insigniaAcento : insignia}>{mesa.estado === "ocupada" ? t.ocupada : t.libre}</span>
            {!mesa.activa && <span className={insignia}>{t.inactiva}</span>}
          </div>
          {puedeEditar && (
            <div className={accionesDeFila}>
              <button type="button" className={botonSecundario} onClick={() => setEditando(true)}>
                {t.editar}
              </button>
              <button
                type="button"
                className={botonSecundario}
                disabled={accion.pendiente}
                onClick={() => accion.correr(() => setActiva({ mesaId: mesa._id, activa: !mesa.activa }), mesa.activa ? t.desactivada : t.activada)}
              >
                {mesa.activa ? t.desactivar : t.activar}
              </button>
              {confirmando ? (
                <>
                  <span className="w-full font-semibold">{TEXTO_ELIMINAR.mesa}</span>
                  <button
                    type="button"
                    className={botonPeligro}
                    disabled={accion.pendiente}
                    onClick={async () => {
                      if (await accion.correr(() => eliminar({ mesaId: mesa._id }), TEXTO_ELIMINAR.mesaHecho)) setConfirmando(false);
                    }}
                  >
                    {TEXTO_ELIMINAR.si}
                  </button>
                  <button type="button" className={botonSecundario} onClick={() => setConfirmando(false)}>
                    {TEXTO_ELIMINAR.volver}
                  </button>
                </>
              ) : (
                <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setConfirmando(true)}>
                  {TEXTO_ELIMINAR.boton}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <Avisos error={accion.error} hecho={null} />
    </li>
  );
}
