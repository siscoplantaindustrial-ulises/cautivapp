import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { rellenar } from "@/lib/acceso/personal";
import { formatearPesos } from "@/lib/carta/dinero";

export type ProductoPublico = FunctionReturnType<typeof api.cartaPublica.carta>[number]["productos"][number];

export interface TextosTarjeta {
  agotado: string;
  etiquetas: Record<string, string>;
  /** "Foto de {nombre}" */
  fotoAlt: string;
}

/**
 * One product of the public carta. R2: without a photo the card is complete, no gap or
 * placeholder. R1/S13: a sold-out product is marked and is not a link, so it cannot be chosen.
 */
export function TarjetaProducto({
  producto,
  t,
  base = "/carta",
}: {
  producto: ProductoPublico;
  t: TextosTarjeta;
  base?: string;
}) {
  const contenido = (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
          <span className={producto.disponible ? "" : "text-text-muted line-through"}>{producto.nombre}</span>
          {!producto.disponible && (
            <span className="rounded-sm bg-danger px-1.5 text-xs font-bold tracking-wide text-bg uppercase">
              {t.agotado}
            </span>
          )}
        </p>
        {producto.descripcion !== null && <p className="text-sm text-text-muted">{producto.descripcion}</p>}
        {producto.etiquetas.length > 0 && (
          <p className="text-xs text-text-muted">{producto.etiquetas.map((e) => t.etiquetas[e] ?? e).join(" · ")}</p>
        )}
        <p className="cifras text-lg font-bold">{formatearPesos(producto.precio)}</p>
      </div>
      {producto.fotoUrl !== null && (
        // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL
        <img
          src={producto.fotoUrl}
          alt={rellenar(t.fotoAlt, { nombre: producto.nombre })}
          width={88}
          height={88}
          loading="lazy"
          className="size-22 shrink-0 rounded-md object-cover"
        />
      )}
    </>
  );

  const clase = "flex items-start gap-3 border-b border-rule py-3";
  return (
    <li>
      {producto.disponible ? (
        <Link href={`${base}/${producto._id}`} className={`${clase} -mx-2 rounded-md px-2 hover:bg-surface`}>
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
