import { Vacio } from "./vacio";

/** A screen that exists in the navigation but has no content yet. */
export function PantallaVacia({ titulo, vacio }: { titulo: string; vacio: { titulo: string; texto: string } }) {
  return (
    <>
      <h1 className="cartel text-5xl">{titulo}</h1>
      <Vacio {...vacio} />
    </>
  );
}
