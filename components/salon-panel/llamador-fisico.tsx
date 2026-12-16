"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { botonPrincipal, botonSecundario, campo, etiqueta, insignia, botonPeligro } from "@/components/acceso/estilos";

const BOTONES = ["A", "B", "C", "D"] as const;
const MOTIVOS = [
  { value: "pedir_cuenta", label: "Pedir la cuenta" },
  { value: "quiero_pedir", label: "Quiero pedir" },
  { value: "necesito_algo", label: "Necesito algo" },
  { value: "otro", label: "Otro" },
] as const;
type Motivo = (typeof MOTIVOS)[number]["value"];
type Boton = { boton: (typeof BOTONES)[number]; codigo: string; motivo: Motivo };

const botonesVacios = (): Boton[] => BOTONES.map((boton) => ({ boton, codigo: "", motivo: boton === "A" ? "pedir_cuenta" : boton === "B" ? "quiero_pedir" : boton === "C" ? "necesito_algo" : "otro" }));

/** Configuration for ESP32 gateways and the RF remotes assigned to tables. */
export function LlamadorFisico() {
  const dispositivos = useQuery(api.llamadores.dispositivos, {});
  const remotos = useQuery(api.llamadores.remotos, {});
  const mesas = useQuery(api.salon.mesas, {});
  const crearDispositivo = useMutation(api.llamadores.crearDispositivo);
  const actualizarDispositivo = useMutation(api.llamadores.actualizarDispositivo);
  const eliminarDispositivo = useMutation(api.llamadores.eliminarDispositivo);
  const [confirmandoGateway, setConfirmandoGateway] = useState<Id<"waiterDevices"> | null>(null);
  const guardarRemoto = useMutation(api.llamadores.guardarRemoto);
  const eliminarRemoto = useMutation(api.llamadores.eliminarRemoto);

  const [nombreGateway, setNombreGateway] = useState("Gateway salón");
  const [secreto, setSecreto] = useState<string | null>(null);
  const [nombreRemoto, setNombreRemoto] = useState("");
  const [mesaId, setMesaId] = useState("");
  const [botones, setBotones] = useState<Boton[]>(botonesVacios);
  const [remotoId, setRemotoId] = useState<Id<"waiterRemotes"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function altaGateway(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      const r = await crearDispositivo({ nombre: nombreGateway });
      setSecreto(r.secreto);
      setNombreGateway("");
    } catch { setError("No se pudo registrar el gateway. Revisá los permisos e intentá de nuevo."); }
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setError(null); setGuardando(true);
    try {
      await guardarRemoto({
        ...(remotoId ? { remotoId } : {}),
        nombre: nombreRemoto,
        tableId: mesaId as Id<"tables">,
        botones,
      });
      setNombreRemoto(""); setMesaId(""); setBotones(botonesVacios()); setRemotoId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el control.");
    } finally { setGuardando(false); }
  }

  if (dispositivos === undefined || remotos === undefined || mesas === undefined) {
    return <p className="text-text-muted">Cargando configuración del llamador…</p>;
  }

  return (
    <section className="flex flex-col gap-5 border-t-2 border-accent/40 pt-6">
      <div>
        <h2 className="cartel text-2xl">Llamador físico</h2>
        <p className="mt-1 max-w-prose text-sm text-text-muted">Un ESP32 puede recibir varios controles. Registrá el gateway una sola vez y asociá cada control a su mesa. Los cambios de botones se guardan acá: no requieren volver a cargar el firmware.</p>
      </div>

      <div className="papel flex flex-col gap-3 p-4">
        <h3 className="font-semibold">Gateways ESP32</h3>
        <form onSubmit={altaGateway} className="flex flex-wrap items-end gap-2">
          <label className={`${etiqueta} min-w-56 flex-1`}>Nombre del dispositivo
            <input className={campo} value={nombreGateway} onChange={(e) => setNombreGateway(e.target.value)} required maxLength={60} />
          </label>
          <button className={botonPrincipal} type="submit">Registrar gateway</button>
        </form>
        {secreto && <div className="rounded-xl border border-accent p-3">
          <p className="font-semibold">Copiá este secreto ahora. No se va a volver a mostrar.</p>
          <code className="my-2 block break-all text-sm">{secreto}</code>
          <button type="button" className={botonSecundario} onClick={() => void navigator.clipboard.writeText(secreto)}>Copiar secreto</button>
          <button type="button" className={`${botonSecundario} ml-2`} onClick={() => setSecreto(null)}>Ya lo guardé</button>
        </div>}
        {dispositivos.length === 0 ? <p className="text-sm text-text-muted">Todavía no hay gateways registrados.</p> : <ul className="flex flex-col gap-2">
          {dispositivos.map((d) => <li key={d._id} className="flex flex-wrap items-center gap-2 rounded-lg border border-rule p-3">
            <span className="flex-1 font-semibold">{d.nombre}</span>
            <span className={insignia}>{d.activo ? "Activo" : "Desactivado"}</span>
            <span className="text-xs text-text-muted">{d.ultimoUsoEn ? "Última conexión: " + new Date(d.ultimoUsoEn).toLocaleString("es-AR") : "Sin conexiones todavía"}</span>
            <button type="button" className={botonSecundario} onClick={() => actualizarDispositivo({ dispositivoId: d._id, activo: !d.activo })}>{d.activo ? "Desactivar" : "Activar"}</button>
            {confirmandoGateway === d._id ? <>
              <span className="w-full font-semibold">¿Eliminar este gateway? El dispositivo deja de funcionar y hay que volver a registrarlo para usarlo.</span>
              <button type="button" className={botonPeligro} onClick={async () => {
                setError(null);
                try { await eliminarDispositivo({ dispositivoId: d._id }); setConfirmandoGateway(null); }
                catch (e) { setError(e instanceof Error ? e.message : "No se pudo eliminar el gateway."); }
              }}>Sí, eliminar</button>
              <button type="button" className={botonSecundario} onClick={() => setConfirmandoGateway(null)}>Volver</button>
            </> : <button type="button" className={botonPeligro} onClick={() => setConfirmandoGateway(d._id)}>Eliminar</button>}
          </li>)}
        </ul>}
      </div>

      <div className="papel flex flex-col gap-3 p-4">
        <h3 className="font-semibold">{remotoId ? "Editar control remoto" : "Agregar control remoto"}</h3>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <label className={etiqueta}>Nombre identificatorio
            <input className={campo} value={nombreRemoto} onChange={(e) => setNombreRemoto(e.target.value)} placeholder="Ej. Control mesa 1" required maxLength={60} />
          </label>
          <label className={etiqueta}>Mesa
            <select className={campo} value={mesaId} onChange={(e) => setMesaId(e.target.value)} required>
              <option value="">Elegí una mesa</option>
              {mesas.filter((m) => m.activa).map((m) => <option key={m._id} value={m._id}>Mesa {m.numero}</option>)}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {botones.map((b, i) => <div key={b.boton} className="rounded-lg border border-rule p-3">
              <p className="mb-2 font-semibold">Botón {b.boton}</p>
              <label className={etiqueta}>Código RF (6 caracteres hex)
                <input className={campo} value={b.codigo} onChange={(e) => setBotones((actuales) => actuales.map((x, n) => n === i ? { ...x, codigo: e.target.value.toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, 6) } : x))} placeholder="3182D4" required minLength={6} maxLength={6} />
              </label>
              <label className={`${etiqueta} mt-2`}>Acción
                <select className={campo} value={b.motivo} onChange={(e) => setBotones((actuales) => actuales.map((x, n) => n === i ? { ...x, motivo: e.target.value as Motivo } : x))}>
                  {MOTIVOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
            </div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={botonPrincipal} type="submit" disabled={guardando || !mesaId}>{guardando ? "Guardando…" : remotoId ? "Guardar cambios" : "Agregar control"}</button>
            {remotoId && <button className={botonSecundario} type="button" onClick={() => { setRemotoId(null); setNombreRemoto(""); setMesaId(""); setBotones(botonesVacios()); }}>Cancelar edición</button>}
          </div>
        </form>
        {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Controles registrados</h3>
        {remotos.length === 0 ? <p className="text-sm text-text-muted">Todavía no hay controles configurados.</p> : remotos.map((r) => <article key={r._id} className="papel flex flex-col gap-3 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="flex-1">{r.nombre} · Mesa {r.mesaNumero ?? "?"}</strong>
            <button type="button" className={botonSecundario} onClick={() => { setRemotoId(r._id); setNombreRemoto(r.nombre); setMesaId(r.tableId); setBotones(BOTONES.map((b) => { const actual = r.botones.find((x) => x.boton === b); return { boton: b, codigo: actual?.codigo ?? "", motivo: actual?.motivo ?? "necesito_algo" }; })); }}>Editar</button>
            <button type="button" className={botonSecundario} onClick={async () => { if (window.confirm("¿Eliminar este control y sus códigos?")) await eliminarRemoto({ remotoId: r._id }); }}>Eliminar</button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {r.botones.map((b) => <div key={b._id} className="rounded-lg border border-rule p-2 text-sm">
              <strong>{b.boton} · {b.codigo}</strong>
              <p className="text-text-muted">{MOTIVOS.find((m) => m.value === b.motivo)?.label}</p>
            </div>)}
          </div>
        </article>)}
      </div>
    </section>
  );
}
