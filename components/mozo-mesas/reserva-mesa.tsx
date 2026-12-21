"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { botonPeligro, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useConsultaViva } from "@/components/sin-conexion/use-consulta";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { personasTexto } from "@/lib/mozo-mesas/reservas";

/** reservas S6: las reservas confirmadas de hoy sin mesa (solo hora, nombre y personas) para elegir una. */
export function SelectorReserva({ copy, valor, alElegir }: { copy: BarCopy; valor: string; alElegir: (id: string) => void }) {
  const t = copy.reservasMesa.elegir;
  const reservas = useConsultaViva(api.reservasMesa.delDia, {});
  if (reservas === undefined || reservas.length === 0) return null;
  return (
    <label className={etiqueta}>
      {t.titulo}
      <select className={campo} value={valor} onChange={(e) => alElegir(e.target.value)}>
        <option value="">{t.sinReserva}</option>
        {reservas.map((r) => (
          <option key={r.id} value={r.id}>
            {rellenar(t.opcion, { hora: r.hora, nombre: r.nombre, personas: personasTexto(r.personas) })}
          </option>
        ))}
      </select>
      <span className="font-normal">{t.ayuda}</span>
    </label>
  );
}

type ReservaVinculada = { nombre: string; personas: number; hora: string; puedeQuitar: boolean };

/** reservas S6: en la mesa abierta, la reserva asociada (con "Quitar" mientras no haya beneficio) o el selector para asociarla. */
export function ReservaDeMesa({ sessionId, reserva, copy }: { sessionId: Id<"tableSessions">; reserva?: ReservaVinculada; copy: BarCopy }) {
  const t = copy.reservasMesa;
  const asociar = useMutation(api.reservasMesa.asociar);
  const desasociar = useMutation(api.reservasMesa.desasociar);
  const accion = useAccion(copy.erroresApi);
  const [elegida, setElegida] = useState("");

  if (reserva !== undefined) {
    return (
      <section aria-label={t.elegir.titulo} className={`${tarjeta} flex flex-col gap-3`}>
        <p className="font-semibold">{rellenar(t.asociada.vinculo, { nombre: reserva.nombre, personas: personasTexto(reserva.personas) })}</p>
        <p className="text-sm text-text-muted">{reserva.hora}</p>
        {reserva.puedeQuitar && (
          <button
            type="button"
            className={`${botonPeligro} min-h-11 self-start`}
            disabled={accion.pendiente}
            onClick={() => accion.correr(() => desasociar({ sessionId }), t.asociada.quitada)}
          >
            {accion.pendiente ? t.asociada.quitando : t.asociada.quitar}
          </button>
        )}
        <Avisos error={accion.error} hecho={accion.hecho} />
      </section>
    );
  }
  return (
    <section aria-label={t.elegir.titulo} className="flex flex-col gap-3">
      <SelectorReserva copy={copy} valor={elegida} alElegir={setElegida} />
      {elegida !== "" && (
        <button
          type="button"
          className={`${botonSecundario} min-h-11 self-start`}
          disabled={accion.pendiente}
          onClick={async () => {
            if (await accion.correr(() => asociar({ sessionId, reservationId: elegida as Id<"reservations"> }), t.elegir.hecho)) setElegida("");
          }}
        >
          {accion.pendiente ? t.elegir.asociando : t.elegir.asociar}
        </button>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </section>
  );
}
