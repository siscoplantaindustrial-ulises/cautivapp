import { Guarda } from "./guarda";

/** Empty state for screens whose content arrives with later features. */
export function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <section className="filete mx-auto w-full max-w-xl px-6 py-8 text-center">
      <h2 className="cartel text-3xl">{titulo}</h2>
      <Guarda className="my-5" />
      <p className="font-serif text-lg italic text-text-muted">{texto}</p>
    </section>
  );
}
