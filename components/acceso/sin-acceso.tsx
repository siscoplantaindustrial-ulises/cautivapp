import Link from "next/link";
import { Guarda } from "@/components/guarda";
import { botonSecundario } from "@/components/pagina-aviso";

/** Estado "sin acceso" de marca: nunca un error, siempre una salida. */
export function SinAcceso({
  titulo,
  texto,
  enlace,
}: {
  titulo: string;
  texto: string;
  enlace: { href: string; label: string };
}) {
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-6 py-10 text-center">
      <h1 className="cartel text-4xl text-primary">{titulo}</h1>
      <Guarda className="max-w-xs" />
      <p className="font-serif text-xl text-text-muted italic">{texto}</p>
      <Link href={enlace.href} className={botonSecundario}>
        {enlace.label}
      </Link>
    </section>
  );
}
