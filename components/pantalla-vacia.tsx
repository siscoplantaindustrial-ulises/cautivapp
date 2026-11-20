import { Grabado } from "./ornamentos/grabado";
import { Portada } from "./portada";
import { Vacio } from "./vacio";

/** A screen that exists in the navigation but has no content yet: title band, empty card and an engraving. */
export function PantallaVacia({
  titulo,
  vacio,
  foto,
}: {
  titulo: string;
  vacio: { titulo: string; texto: string };
  /** Ambience photo for the title band (`currentBar().theme.fotos.*`). */
  foto?: string;
}) {
  return (
    <>
      <Portada foto={foto} titulo={titulo} nivel={1} />
      <Vacio {...vacio} />
      <Grabado variante="rancho" className="mx-auto max-w-md" />
    </>
  );
}
