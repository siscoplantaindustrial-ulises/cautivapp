"use client";

import { useState } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { SinAcceso } from "@/components/acceso/sin-acceso";
import { useAcceso } from "@/components/acceso/contexto";
import { hoyDelBar } from "@/lib/reservas-panel/agenda";
import { useAhora } from "@/lib/viandas/ahora";
import { Agenda } from "./agenda";
import { ConfiguracionReservas } from "./configuracion";
import { FormularioReserva } from "./formulario-reserva";
import { mesDelBar } from "./mes";
import { MesPanel } from "./mes-panel";

type Pestana = "agenda" | "mes" | "nueva" | "configuracion";

/** `/panel/reservas`: agenda del día, reserva telefónica y horario (`reservations.manage`). */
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
  const [pestana, setPestana] = useState<Pestana>("agenda");
  // `null` hasta que el usuario navega: entonces rige el "hoy" del bar leído al montar (nunca durante el prerender).
  const ahora = useAhora();
  const [elegida, setFecha] = useState<string | null>(null);
  const fecha = elegida ?? (ahora === null ? null : hoyDelBar(ahora, zonaHoraria));
  if (!permisos.includes("reservations.manage")) {
    return <SinAcceso titulo={sinAcceso.titulo} texto={t.sinAcceso} enlace={{ href: "/", label: sinAcceso.volver }} />;
  }
  if (fecha === null) return null;
  const opciones: { clave: Pestana; texto: string }[] = [
    { clave: "agenda", texto: t.pestanas.agenda },
    { clave: "mes", texto: t.pestanas.mes },
    { clave: "nueva", texto: t.pestanas.nueva },
    { clave: "configuracion", texto: t.pestanas.configuracion },
  ];
  return (
    <div className={`flex max-w-3xl flex-col gap-6 p-4 sm:p-6 ${pestana === "agenda" ? "xl:max-w-none" : pestana === "mes" ? "xl:max-w-5xl" : ""}`}>
      <h1 className="cartel text-4xl">{t.titulo}</h1>
      <div role="tablist" aria-label={t.pestanas.etiqueta} className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:max-w-3xl">
        {opciones.map((o) => (
          <button
            key={o.clave}
            type="button"
            role="tab"
            aria-selected={pestana === o.clave}
            onClick={() => setPestana(o.clave)}
            className={`min-h-12 rounded-full px-2 text-sm font-semibold transition sm:text-base ${
              pestana === o.clave ? "border border-on-seleccion bg-seleccion text-on-seleccion" : "border border-rule bg-surface text-text"
            }`}
          >
            {o.texto}
          </button>
        ))}
      </div>
      {pestana === "agenda" && <Agenda fecha={fecha} onFecha={setFecha} zonaHoraria={zonaHoraria} t={t} mensajes={mensajes} />}
      {pestana === "mes" && ahora !== null && (
        <MesPanel
          mesInicial={mesDelBar(ahora, zonaHoraria)}
          t={t}
          onDia={(f) => {
            setFecha(f);
            setPestana("agenda");
          }}
        />
      )}
      {pestana === "nueva" && <FormularioReserva fechaInicial={fecha} t={t} mensajes={mensajes} />}
      {pestana === "configuracion" && <ConfiguracionReservas t={t} mensajes={mensajes} />}
    </div>
  );
}
