"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { botonPrincipal } from "@/components/pagina-aviso";
import { formatearPesos } from "@/lib/carta/dinero";
import { useAhora } from "@/lib/viandas/ahora";
import { diaRotulo, horarioTexto } from "@/lib/viandas/viandas";

const texto = "font-serif leading-snug text-text-muted italic text-[clamp(1rem,2.1dvh,1.25rem)]";

/** S3: today's vianda on Hoy; the empty-state copy when there is none (or while loading). */
export function HoyVianda({ vacio, zona }: { vacio: string; zona: string }) {
  const menus = useQuery(api.viandas.menus, {});
  const ahora = useAhora();
  const hoy = ahora === null ? undefined : menus?.find((m) => diaRotulo(m.fecha, ahora, zona) === "Hoy");
  if (hoy === undefined) return <p className={texto}>{vacio}</p>;

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {hoy.platos.map((p) => (
          <li key={p._id} className="flex flex-col">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-display text-xl">{p.nombre}</span>
              <span className="cifras font-sans font-bold text-primary">{formatearPesos(p.precio)}</span>
            </p>
            {p.guarniciones.length > 0 && (
              <span className="text-sm text-text-muted">Con {p.guarniciones.join(" o ")}</span>
            )}
            <span className="text-sm text-text-muted">{p.disponibles > 0 ? `Quedan ${p.disponibles}` : "Agotado"}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-text-muted">
        {horarioTexto(hoy)}
      </p>
      <Link
        href="/viandas"
        className={`${botonPrincipal} self-start`}
      >
        Pedir vianda
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
