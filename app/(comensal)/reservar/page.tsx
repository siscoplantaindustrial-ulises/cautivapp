import type { Metadata } from "next";
import { Grabado } from "@/components/ornamentos/grabado";
import { Portada } from "@/components/portada";
import { Reservar } from "@/components/reservas/reservar";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.reservas.titulo };
}

/** S1 S3 S5: reservar mesa sin cuenta (nombre y teléfono). */
export default function ReservarPage() {
  const { bar, copy, theme } = currentBar();
  return (
    <>
      <Portada foto={theme.fotos.reservas} titulo={copy.reservas.titulo} subtitulo={copy.reservas.subtitulo} nivel={1}>
        <Grabado variante="llanura" className="absolute inset-x-0 bottom-0 opacity-20" />
      </Portada>
      <Reservar t={copy.reservas} zona={bar.zonaHoraria} />
    </>
  );
}
