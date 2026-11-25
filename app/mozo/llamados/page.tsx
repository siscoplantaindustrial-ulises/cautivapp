import { PantallaLlamados } from "@/components/llamados/pantalla-llamados";
import { currentBar } from "@/lib/brand/current";

/** llamar-mozo S8: the waiter's Llamados screen (Voy / Atendido, with sound). */
export default function LlamadosPage() {
  const { copy } = currentBar();
  return (
    <>
      <h1 className="cartel text-5xl">{copy.llamados.titulo}</h1>
      <PantallaLlamados copy={copy} />
    </>
  );
}
