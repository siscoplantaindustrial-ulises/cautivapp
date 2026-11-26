"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_CUENTA as t } from "@/bars/la-cautiva/textos-cuenta";
import { TEXTOS_COMANDAS } from "@/bars/la-cautiva/textos-comandas";
import { botonPrincipal, botonSecundario, campo, etiqueta, insignia, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Chips } from "@/components/cuenta/chips";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { formatearPesos } from "@/lib/carta/dinero";
import { elegirNombreNuevo } from "@/lib/comandas/comanda";
import { alternarPersona, esCambioAjeno, itemsAsignables } from "@/lib/cuenta/cuenta";

/**
 * pago-por-items S3 S11: the waiter changes who each item goes to (several names = shared; none = "de la mesa"). A covered
 * item (paid, in process or with a fraction taken) is shown locked: the server would reject the change anyway. Collapsed by
 * default so the bill stays short on a phone.
 */
export function AsignarMesa({ mesaId, cuenta, copy }: { mesaId: string; cuenta: Cuenta; copy: BarCopy }) {
  const asignar = useMutation(api.personas.asignar);
  const crear = useMutation(api.personas.crear);
  const accion = useAccion(copy.erroresApi);
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [elegidas, setElegidas] = useState<string[]>([]);
  // the list the item had when the editor opened: the server rejects the save if it changed meanwhile
  const [inicial, setInicial] = useState<string[]>([]);
  const [recargar, setRecargar] = useState<string | null>(null);
  const cambioAjeno = useRef(false);
  const [agregando, setAgregando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [errorNombre, setErrorNombre] = useState<string | null>(null);

  const personas = cuenta.porPersona?.personas ?? [];
  const items = itemsAsignables(cuenta);
  const nombreDe = (id: string) => personas.find((p) => p.id === id)?.nombre ?? "";

  // After a CONFLICT of the server: the editor starts again from what the live bill says now.
  if (recargar !== null) {
    const vivo = items.find((x) => x.itemId === recargar);
    setRecargar(null);
    if (vivo !== undefined) {
      setElegidas(vivo.personaIds);
      setInicial(vivo.personaIds);
    }
  }

  if (items.length === 0) return null;
  if (!abierto) {
    return (
      <button type="button" className={`${botonSecundario} min-h-12 w-full`} onClick={() => setAbierto(true)}>
        {t.asignar.abrir}
      </button>
    );
  }

  async function agregarPersona() {
    const r = elegirNombreNuevo(nombre, personas);
    if (!r.ok) return setErrorNombre(TEXTOS_COMANDAS.cargar.nombreErrores[r.motivo]);
    if (r.persona.id !== undefined) {
      setErrorNombre(null);
      setAgregando(false);
      setNombre("");
      return;
    }
    const ok = await accion.correr(() => crear({ mesaId: mesaId as Id<"tables">, nombre: r.persona.nombre }), t.asignar.nombreAgregado);
    if (ok) {
      setErrorNombre(null);
      setAgregando(false);
      setNombre("");
    }
  }

  return (
    <section aria-label={t.asignar.titulo} className={`${tarjeta} flex flex-col gap-4`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="cartel text-xl">{t.asignar.titulo}</h3>
        <button type="button" className={`${botonSecundario} min-h-12`} onClick={() => setAbierto(false)}>
          {t.asignar.cerrar}
        </button>
      </div>
      <p className="text-sm text-text-muted">{t.asignar.ayuda}</p>

      {agregando ? (
        <div className="flex flex-col gap-2">
          <label className={etiqueta}>
            {t.asignar.nombreCampo}
            <input className={campo} maxLength={30} placeholder={t.asignar.nombreEjemplo} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          {errorNombre && <p role="alert" className="font-semibold text-danger">{errorNombre}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={`${botonPrincipal} min-h-12`} disabled={accion.pendiente} onClick={agregarPersona}>
              {accion.pendiente ? t.asignar.nombreAgregando : t.asignar.nombreAgregar}
            </button>
            <button type="button" className={`${botonSecundario} min-h-12`} onClick={() => setAgregando(false)}>
              {t.asignar.cancelar}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${botonSecundario} min-h-12 self-start`} onClick={() => setAgregando(true)}>
          {t.asignar.nombreNuevo}
        </button>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />

      <ul className="flex flex-col">
        {items.map((i) => {
          const abiertoItem = editando === i.itemId;
          return (
            <li key={i.itemId} className="flex flex-col gap-2 border-b border-dashed border-rule py-3 last:border-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                  <span className="font-semibold">
                    {i.cantidad} × {i.nombre}
                  </span>
                  <span className="text-sm text-text-muted">
                    {i.personaIds.length === 0 ? t.asignar.deLaMesa : t.asignar.a(i.personaIds.map(nombreDe).join(", "))}
                  </span>
                </div>
                <span className="cifras shrink-0">{formatearPesos(i.neto)}</span>
              </div>
              {i.bloqueado ? (
                <p className="flex items-center gap-2 text-sm text-text-muted">
                  <span aria-hidden>🔒</span>
                  <span className={insignia}>{t.asignar.bloqueado}</span>
                </p>
              ) : abiertoItem ? (
                <div className="flex flex-col gap-3">
                  <Chips
                    etiqueta={t.asignar.titulo}
                    opciones={personas.map((p) => ({ id: p.id, texto: p.nombre }))}
                    elegidas={elegidas}
                    alElegir={(id) => setElegidas((e) => alternarPersona(e, id))}
                    deshabilitado={accion.pendiente}
                  />
                  {elegidas.length === 0 && <p className="text-sm font-semibold">{t.asignar.deLaMesa}</p>}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      className={`${botonPrincipal} min-h-12`}
                      disabled={accion.pendiente}
                      onClick={async () => {
                        const ok = await accion.correr(
                          () =>
                            asignar({
                              mesaId: mesaId as Id<"tables">,
                              itemId: i.itemId as Id<"orderItems">,
                              personaIds: elegidas as Id<"sessionPersons">[],
                              esperado: inicial as Id<"sessionPersons">[],
                            }).catch((e: unknown) => {
                              cambioAjeno.current = esCambioAjeno(e);
                              throw e;
                            }),
                          t.asignar.guardado,
                        );
                        if (ok) setEditando(null);
                        else if (cambioAjeno.current) {
                          // somebody else changed the item: reload the editor from the live bill (the message asks to review)
                          cambioAjeno.current = false;
                          setRecargar(i.itemId);
                        }
                      }}
                    >
                      {accion.pendiente ? t.asignar.guardando : t.asignar.guardar}
                    </button>
                    <button type="button" className={`${botonSecundario} min-h-12`} disabled={accion.pendiente} onClick={() => setEditando(null)}>
                      {t.asignar.cancelar}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${botonSecundario} min-h-12 self-start`}
                  onClick={() => {
                    setEditando(i.itemId);
                    setElegidas(i.personaIds);
                    setInicial(i.personaIds);
                  }}
                >
                  {t.asignar.cambiar}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
