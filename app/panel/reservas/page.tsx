import type { Metadata } from "next";
import { PantallaReservas } from "@/components/reservas-panel/pantalla-reservas";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Reservas" };

/** Agenda, reserva telefónica y franjas del bar (`reservations.manage`). */
export default function ReservasPage() {
  const { bar, copy } = currentBar();
  return (
    <PantallaReservas
      zonaHoraria={bar.zonaHoraria}
      textos={copy.reservasPanel}
      mensajes={copy.erroresApi}
      sinAcceso={copy.acceso.sinAcceso}
    />
  );
}
