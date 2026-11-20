import { Guarda } from "./guarda";

/** Empty state for screens whose content arrives with later features. */
export function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <section className="filete mx-auto w-full max-w-xl px-6 py-9 text-center">
      <h2 className="cartel text-2xl sm:text-3xl">{titulo}</h2>
      <Guarda className="mx-auto my-5 max-w-56" />
      <p className="font-serif text-lg text-text-muted italic">{texto}</p>
    </section>
  );
}
