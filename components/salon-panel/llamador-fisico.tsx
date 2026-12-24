"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent } from "react";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Menu } from "@/components/panel/menu";
import { botonFila, botonTexto, botonTextoPeligro, EncabezadoSeccion, Estado, filaPanel, PanelLateral, PiePanel, Ventana } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BOTONES, Emparejamiento, MOTIVOS, MOTIVOS_POR_DEFECTO, type BotonLetra, type Motivo } from "./llamador-emparejamiento";

type Boton = { boton: BotonLetra; codigo: string; motivo: Motivo };
type Remoto = FunctionReturnType<typeof api.llamadores.remotos>[number];
type Mesa = FunctionReturnType<typeof api.salon.mesas>[number];
type Gateway = FunctionReturnType<typeof api.llamadores.dispositivos>[number];

const botonesDe = (remoto?: Remoto): Boton[] =>
  BOTONES.map((boton) => {
    const actual = remoto?.botones.find((x) => x.boton === boton);
    return { boton, codigo: actual?.codigo ?? "", motivo: actual?.motivo ?? (remoto ? "necesito_algo" : MOTIVOS_POR_DEFECTO[boton]) };
  });

const mensaje = (e: unknown, porDefecto: string) => (e instanceof Error ? e.message : porDefecto);

/** Configuration for ESP32 gateways and the RF remotes assigned to tables. */
export function LlamadorFisico() {
  const dispositivos = useQuery(api.llamadores.dispositivos, {});
  const remotos = useQuery(api.llamadores.remotos, {});
  const mesas = useQuery(api.salon.mesas, {});
  const actualizarDispositivo = useMutation(api.llamadores.actualizarDispositivo);
  const eliminarDispositivo = useMutation(api.llamadores.eliminarDispositivo);
  /** Control abierto en el panel lateral, o "nuevo". */
  const [abierto, setAbierto] = useState<Id<"waiterRemotes"> | "nuevo" | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [confirmando, setConfirmando] = useState<Gateway | null>(null);
  const [secreto, setSecreto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (dispositivos === undefined || remotos === undefined || mesas === undefined) {
    return <p className="text-text-muted">Cargando configuración del llamador…</p>;
  }

  const remoto = remotos.find((r) => r._id === abierto);

  async function alternar(d: Gateway) {
    setError(null);
    try { await actualizarDispositivo({ dispositivoId: d._id, activo: !d.activo }); }
    catch (e) { setError(mensaje(e, "No se pudo actualizar el gateway.")); }
  }

  async function borrarGateway(d: Gateway) {
    setError(null);
    try { await eliminarDispositivo({ dispositivoId: d._id }); setConfirmando(null); }
    catch (e) { setError(mensaje(e, "No se pudo eliminar el gateway.")); }
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col">
        <EncabezadoSeccion titulo="Llamador físico">
          <button type="button" className={botonTexto} onClick={() => setAbierto("nuevo")}>Agregar control</button>
        </EncabezadoSeccion>
        {remotos.length === 0 ? <p className="py-3 text-sm text-text-muted">Todavía no hay controles configurados.</p> : <ul>
          {remotos.map((r) => <li key={r._id} className={`${filaPanel} flex min-h-14 items-center`}>
            <button type="button" className={`${botonFila} flex-1 font-semibold`} onClick={() => setAbierto(r._id)}>
              {r.nombre} · Mesa {r.mesaNumero ?? "?"}
            </button>
          </li>)}
        </ul>}
      </div>

      <div className="flex flex-col gap-2">
        <EncabezadoSeccion titulo="Gateways ESP32">
          <button type="button" className={botonTexto} onClick={() => setRegistrando(true)}>Registrar gateway</button>
        </EncabezadoSeccion>
        {!confirmando && error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
        {secreto && <div className="flex flex-col items-start gap-2 rounded-xl border border-accent p-4">
          <p className="font-semibold">Copiá este secreto ahora. No se va a volver a mostrar.</p>
          <code className="block break-all text-sm">{secreto}</code>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={botonPrincipal} onClick={() => void navigator.clipboard.writeText(secreto)}>Copiar secreto</button>
            <button type="button" className={botonSecundario} onClick={() => setSecreto(null)}>Ya lo guardé</button>
          </div>
        </div>}
        {dispositivos.length === 0 ? <p className="text-sm text-text-muted">Todavía no hay gateways registrados.</p> : <ul>
          {dispositivos.map((d) => <li key={d._id} className="flex items-center gap-3 border-b border-rule px-2 py-3">
            <div className="mr-auto min-w-0">
              <span className="block font-semibold [overflow-wrap:anywhere]">{d.nombre}</span>
              <span className="text-sm text-text-muted">{d.ultimoUsoEn ? "Última conexión: " + new Date(d.ultimoUsoEn).toLocaleString("es-AR") : "Sin conexiones todavía"}</span>
            </div>
            <Estado tono={d.activo ? "bien" : "apagado"}>{d.activo ? "Activo" : "Desactivado"}</Estado>
            <Menu
              etiqueta={`Opciones de ${d.nombre}`}
              claseBoton={botonTexto}
              opciones={[
                { texto: d.activo ? "Desactivar" : "Activar", alElegir: () => void alternar(d) },
                { texto: "Eliminar", peligro: true, alElegir: () => { setError(null); setConfirmando(d); } },
              ]}
            >
              ⋯
            </Menu>
          </li>)}
        </ul>}
      </div>

      {(abierto === "nuevo" || remoto) && <PanelControl key={abierto} remoto={remoto} mesas={mesas} alCerrar={() => setAbierto(null)} />}
      {registrando && <AltaGateway alCerrar={() => setRegistrando(false)} alRegistrar={setSecreto} />}
      {confirmando && <Ventana titulo={`Eliminar ${confirmando.nombre}`} alCerrar={() => setConfirmando(null)}>
        <p>¿Eliminar este gateway? El dispositivo deja de funcionar y hay que volver a registrarlo para usarlo.</p>
        {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={() => setConfirmando(null)}>Volver</button>
          <button type="button" className={botonPeligro} onClick={() => void borrarGateway(confirmando)}>Sí, eliminar</button>
        </div>
      </Ventana>}
    </section>
  );
}

function AltaGateway({ alCerrar, alRegistrar }: { alCerrar: () => void; alRegistrar: (secreto: string) => void }) {
  const crear = useMutation(api.llamadores.crearDispositivo);
  const [nombre, setNombre] = useState("Gateway salón");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Con el alta en curso no se cierra: se perdería el error.
  const cerrar = () => { if (!guardando) alCerrar(); };

  async function registrar(e: FormEvent) {
    e.preventDefault(); setError(null); setGuardando(true);
    try {
      const r = await crear({ nombre });
      alRegistrar(r.secreto);
      alCerrar();
    } catch { setError("No se pudo registrar el gateway. Revisá los permisos e intentá de nuevo."); setGuardando(false); }
  }

  return (
    <Ventana titulo="Registrar gateway" alCerrar={cerrar}>
      <form onSubmit={registrar} className="flex flex-col gap-4">
        <label className={etiqueta}>Nombre del dispositivo
          <input className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={60} />
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={cerrar}>Cancelar</button>
          <button type="submit" className={botonPrincipal} disabled={guardando}>Registrar</button>
        </div>
      </form>
    </Ventana>
  );
}

/** Alta o edición de un control: emparejado guiado o códigos a mano. */
export function PanelControl({ remoto, mesas, alCerrar }: { remoto?: Remoto; mesas: Mesa[]; alCerrar: () => void }) {
  const guardarRemoto = useMutation(api.llamadores.guardarRemoto);
  const iniciarEmparejamiento = useMutation(api.llamadores.iniciarEmparejamiento);
  const eliminarRemoto = useMutation(api.llamadores.eliminarRemoto);
  const [nombre, setNombre] = useState(remoto?.nombre ?? "");
  const [mesaId, setMesaId] = useState<string>(remoto?.tableId ?? "");
  const [botones, setBotones] = useState<Boton[]>(() => botonesDe(remoto));
  const [manual, setManual] = useState(remoto !== undefined);
  const [emparejamientoId, setEmparejamientoId] = useState<Id<"waiterPairings"> | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const remotoId = remoto?._id;
  const titulo = remoto ? "Editar control remoto" : "Agregar control";
  // Con algo en curso no se cierra: el error se perdería.
  const cerrar = () => { if (!guardando) alCerrar(); };

  async function emparejar() {
    setError(null);
    try {
      setEmparejamientoId(await iniciarEmparejamiento({ nombre, tableId: mesaId as Id<"tables">, ...(remotoId ? { remotoId } : {}) }));
    } catch (e) {
      setError(mensaje(e, "No se pudo iniciar el emparejamiento."));
    }
  }

  async function guardar() {
    setError(null); setGuardando(true);
    try {
      await guardarRemoto({ ...(remotoId ? { remotoId } : {}), nombre, tableId: mesaId as Id<"tables">, botones });
      alCerrar();
    } catch (e) {
      setError(mensaje(e, "No se pudo guardar el control."));
      setGuardando(false);
    }
  }

  async function eliminar() {
    if (!remotoId) return;
    setError(null); setGuardando(true);
    try {
      await eliminarRemoto({ remotoId });
      alCerrar();
    } catch (e) {
      setError(mensaje(e, "No se pudo eliminar el control."));
      setGuardando(false);
    }
  }

  const cambiar = (i: number, cambio: Partial<Boton>) => setBotones((actuales) => actuales.map((x, n) => (n === i ? { ...x, ...cambio } : x)));
  const alerta = error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>;

  return (
    <>
      <PanelLateral titulo={titulo} cerrar="Cerrar" alCerrar={cerrar}>
        {emparejamientoId ? <div className="flex flex-col gap-3 p-5">
          <Emparejamiento
            emparejamientoId={emparejamientoId}
            motivosIniciales={{ A: botones[0].motivo, B: botones[1].motivo, C: botones[2].motivo, D: botones[3].motivo }}
            onTerminar={alCerrar}
            onReintentar={emparejar}
          />
          {alerta}
        </div> : <form onSubmit={(e) => { e.preventDefault(); void (manual ? guardar() : emparejar()); }} className="flex flex-1 flex-col">
          <div className="flex flex-col gap-4 p-5">
            <label className={etiqueta}>Nombre identificatorio
              <input className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Control mesa 1" required maxLength={60} />
            </label>
            <label className={etiqueta}>Mesa
              <select className={campo} value={mesaId} onChange={(e) => setMesaId(e.target.value)} required>
                <option value="">Elegí una mesa</option>
                {mesas.filter((m) => m.activa).map((m) => <option key={m._id} value={m._id}>Mesa {m.numero}</option>)}
              </select>
            </label>
            {manual && botones.map((b, i) => <fieldset key={b.boton} className="grid gap-2 border-t border-rule pt-3 sm:grid-cols-2">
              <legend className="pr-2 font-semibold">Botón {b.boton}</legend>
              <label className={etiqueta}>Código RF (6 caracteres hex)
                <input className={campo} value={b.codigo} onChange={(e) => cambiar(i, { codigo: e.target.value.toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, 6) })} placeholder="3182D4" required minLength={6} maxLength={6} />
              </label>
              <label className={etiqueta}>Acción
                <select className={campo} value={b.motivo} onChange={(e) => cambiar(i, { motivo: e.target.value as Motivo })}>
                  {MOTIVOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
            </fieldset>)}
            <div className="flex flex-wrap items-center gap-x-3">
              {remoto && <button className={botonTexto} type="button" disabled={!mesaId || !nombre.trim()} onClick={() => void emparejar()}>Volver a emparejar</button>}
              {!manual && <button className={botonTexto} type="button" onClick={() => setManual(true)}>Cargar códigos a mano</button>}
              {remoto && <button className={`${botonTextoPeligro} ml-auto`} type="button" onClick={() => { setError(null); setConfirmando(true); }}>Eliminar</button>}
            </div>
          </div>
          <PiePanel avisos={!confirmando && alerta}>
            <button className={botonSecundario} type="button" onClick={cerrar}>Cancelar</button>
            {manual
              ? <button className={botonPrincipal} type="submit" disabled={guardando || !mesaId}>{guardando ? "Guardando…" : remoto ? "Guardar cambios" : "Agregar control"}</button>
              : <button className={botonPrincipal} type="submit" disabled={!mesaId || !nombre.trim()}>Emparejar</button>}
          </PiePanel>
        </form>}
      </PanelLateral>
      {confirmando && <Ventana titulo={titulo} alCerrar={() => { if (!guardando) setConfirmando(false); }}>
        <p>¿Eliminar este control y sus códigos?</p>
        {alerta}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={botonSecundario} disabled={guardando} onClick={() => setConfirmando(false)}>Volver</button>
          <button type="button" className={botonPeligro} disabled={guardando} onClick={() => void eliminar()}>Sí, eliminar</button>
        </div>
      </Ventana>}
    </>
  );
}
