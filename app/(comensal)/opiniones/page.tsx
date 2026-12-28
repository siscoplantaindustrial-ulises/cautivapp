import type { Metadata } from "next";
import { FormularioOpinion } from "@/components/opiniones/formulario-opinion";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.opiniones.titulo };
}

/** Quejas y reseñas: un campo y enviar, sin cuenta ni datos del comensal. */
export default function OpinionesPage() {
  const { opiniones, erroresApi } = currentBar().copy;
  return (
    <>
      <h1 className="cartel text-5xl">{opiniones.titulo}</h1>
      <FormularioOpinion t={opiniones} erroresApi={erroresApi} />
    </>
  );
}
