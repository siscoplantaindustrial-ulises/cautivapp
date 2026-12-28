import type { Metadata } from "next";
import { MiMesa } from "@/components/mesa-comensal/mi-mesa";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/mesa")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

export default function MesaPage() {
  const { copy, theme } = currentBar();
  return <MiMesa titulo={item().label} vacio={copy.comensal.vacio.mesa} foto={theme.fotos.mesa} erroresApi={copy.erroresApi} enlaceOpinion={copy.opiniones.enlace} />;
}
