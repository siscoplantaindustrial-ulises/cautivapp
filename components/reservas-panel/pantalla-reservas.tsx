"use client";

import { useState } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { SinAcceso } from "@/components/acceso/sin-acceso";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal } from "@/components/acceso/estilos";
import { EncabezadoPanel, PestanasVista, pantallaPanel } from "@/components/panel/piezas";
import { hoyDelBar } from "@/lib/reservas-panel/agenda";
import { useAhora } from "@/lib/viandas/ahora";
import { Agenda } from "./agenda";
import { ConfiguracionReservas } from "./configuracion";
import { NuevaReserva } from "./formulario-reserva";
import { mesDelBar } from "./mes";
import { MesPanel } from "./mes-panel";

type Vista = "agenda" | "mes" | "configuracion";

/** `/panel/reservas`: agenda del día, mes, horario y reserva telefónica (`reservations.manage`). */
export function PantallaReservas({
  zonaHoraria,
  textos: t,
  mensajes,
  sinAcceso,
}: {
  zonaHoraria: string;
  textos: BarCopy["reservasPanel"];
  mensajes: MensajesApi;
  sinAcceso: BarCopy["acceso"]["sinAcceso"];
}) {
  const permisos = useAcceso()?.permisos ?? [];
  const [vista, setVista] = useState<Vista>("agenda");
  const [creando, setCreando] = useState(false);
  // El panel se desmonta al cargar la reserva: el aviso queda en la pantalla.
  const [hecho, setHecho] = useState<string | null>(null);
  // `null` hasta que el usuario navega: entonces rige el "hoy" del bar leído al montar (nunca durante el prerender).
  const ahora = useAhora();
  const [elegida, setFecha] = useState<string | null>(null);
  const fecha = elegida ?? (ahora === null ? null : hoyDelBar(ahora, zonaHoraria));
  if (!permisos.includes("reservations.manage")) {
    return <SinAcceso titulo={sinAcceso.titulo} texto={t.sinAcceso} enlace={{ href: "/", label: sinAcceso.volver }} />;
  }
  if (fecha === null) return null;
  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={t.titulo}>
        <button
          type="button"
          className={botonPrincipal}
          onClick={() => {
            setHecho(null);
            setCreando(true);
          }}
        >
          {t.nueva.titulo}
        </button>
      </EncabezadoPanel>
      <PestanasVista
        etiqueta={t.pestanas.etiqueta}
        opciones={(["agenda", "mes", "configuracion"] as const).map((valor) => ({ valor, texto: t.pestanas[valor] }))}
        valor={vista}
        onCambio={(v) => {
          setHecho(null);
          setVista(v);
        }}
      />
      {hecho && (
        <p role="status" className="font-semibold text-success">
          {hecho}
        </p>
      )}
      {vista === "agenda" && <Agenda fecha={fecha} onFecha={setFecha} zonaHoraria={zonaHoraria} t={t} mensajes={mensajes} />}
      {vista === "mes" && ahora !== null && (
        <MesPanel
          mesInicial={mesDelBar(ahora, zonaHoraria)}
          t={t}
          onDia={(f) => {
            setFecha(f);
            setVista("agenda");
          }}
        />
      )}
      {vista === "configuracion" && <ConfiguracionReservas t={t} mensajes={mensajes} />}
      {creando && (
        <NuevaReserva
          fechaInicial={fecha}
          t={t}
          mensajes={mensajes}
          onCerrar={() => setCreando(false)}
          onGuardada={() => {
            setCreando(false);
            setHecho(t.nueva.guardada);
          }}
        />
      )}
    </div>
  );
}
