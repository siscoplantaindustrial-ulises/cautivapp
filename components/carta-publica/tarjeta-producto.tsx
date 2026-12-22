import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { insigniaAcento } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { formatearPesos } from "@/lib/carta/dinero";

export type ProductoPublico = FunctionReturnType<typeof api.cartaPublica.carta>[number]["productos"][number];

export interface TextosTarjeta {
  agotado: string;
  etiquetas: Record<string, string>;
  /** "Foto de {nombre}" */
  fotoAlt: string;
}

/** Engraved plate with cutlery: the small vignette of a row that has no photo (decorative). */
function VinetaPlato() {
  return (
    <span
      aria-hidden="true"
      className="grid size-[6.5rem] shrink-0 place-items-center rounded-xl border border-rule bg-bg/60 text-ornament shadow-inner"
    >
      <svg viewBox="0 0 64 64" className="size-14" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="32" cy="34" r="15" />
        <circle cx="32" cy="34" r="10" />
        <path d="M8 14v12c0 3 2 5 4 5s4-2 4-5V14M12 14v38M56 14c-4 2-6 7-6 13 0 4 2 6 4 6h2M54 33v19" />
        <path d="M27 31c2-3 7-3 10 0" />
      </svg>
    </span>
  );
}

/**
 * One product of the public carta. R2: without a photo the card is complete: an engraved plate
 * vignette takes the photo's place. R1/S13: a sold-out product is marked and is not a link, so
 * it cannot be chosen. `conAgregar` (take away) adds the round "+" affordance of the open action.
 */
export function TarjetaProducto({
  producto,
  t,
  base = "/carta",
  conAgregar = false,
}: {
  producto: ProductoPublico;
  t: TextosTarjeta;
  base?: string;
  conAgregar?: boolean;
}) {
  const contenido = (
    <>
      {producto.fotoUrl !== null ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL
        <img
          src={producto.fotoUrl}
          alt={rellenar(t.fotoAlt, { nombre: producto.nombre })}
          width={104}
          height={104}
          loading="lazy"
          className={`size-[6.5rem] shrink-0 rounded-xl object-cover shadow-md ${producto.disponible ? "" : "grayscale"}`}
        />
      ) : (
        <VinetaPlato />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className={`font-display text-xl leading-tight ${producto.disponible ? "" : "text-text-muted line-through"}`}>
            {producto.nombre}
          </span>
          {!producto.disponible && <span className={`${insigniaAcento} tracking-wide uppercase`}>{t.agotado}</span>}
        </p>
        {producto.descripcion !== null && (
          <p className="font-serif leading-snug text-text-muted italic">{producto.descripcion}</p>
        )}
        {producto.etiquetas.length > 0 && (
          <p className="rotulo">{producto.etiquetas.map((e) => t.etiquetas[e] ?? e).join(" · ")}</p>
        )}
        <p className="cifras mt-0.5 font-sans text-lg font-bold text-primary">{formatearPesos(producto.precio)}</p>
      </div>
      {conAgregar && producto.disponible && (
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center self-end rounded-full bg-accion text-2xl leading-none font-bold text-on-accion shadow-md"
        >
          +
        </span>
      )}
    </>
  );

  const clase = "papel flex items-center gap-4 p-3 lg:h-full";
  return (
    <li className="py-1.5">
      {producto.disponible ? (
        <Link href={`${base}/${producto._id}`} className={`${clase} transition active:scale-[0.99] hover:border-primary`}>
          {contenido}
        </Link>
      ) : (
        <div className={clase} aria-disabled="true">
          {contenido}
        </div>
      )}
    </li>
  );
}
