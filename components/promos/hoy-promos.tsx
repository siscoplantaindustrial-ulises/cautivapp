"use client";

import { useQuery } from "convex/react";
import type { TextosHoyPromos } from "@/bars/types";
import { api } from "@/convex/_generated/api";
import { aplicaTexto, beneficioTexto, ventanaTexto, type PromoPublica } from "@/lib/promos/texto";

const texto = "font-serif leading-snug text-text-muted italic text-[clamp(1rem,2.1dvh,1.25rem)]";

/** The list itself (no data loading), so it renders the same on the server and in tests. */
export function ListaPromosHoy({ promos, textos }: { promos: PromoPublica[]; textos: TextosHoyPromos }) {
  if (promos.length === 0) return <p className={texto}>{textos.vacio}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {promos.map((p, i) => (
        <li key={`${p.nombre}-${i}`} className="flex flex-col">
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-display text-xl">{p.nombre}</span>
            <span className="cifras font-sans font-bold text-primary">{beneficioTexto(p, textos)}</span>
          </p>
          <span className="text-sm text-text-muted">{aplicaTexto(p, textos)}</span>
          <span className="text-sm text-text-muted">
            {ventanaTexto(p, textos)} · {textos.soloSalon}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** S12: today's promos on Hoy; the empty-state copy when there are none (or while loading). */
export function HoyPromos({ textos }: { textos: TextosHoyPromos }) {
  const promos = useQuery(api.promosPublicas.vigentes, {});
  // promo-libre: a libre is not a discount; T4 lists it on Hoy with its amount per person.
  const descuentos = (promos ?? []).filter((p): p is typeof p & { tipo: PromoPublica["tipo"] } => p.tipo !== "libre");
  return <ListaPromosHoy promos={descuentos} textos={textos} />;
}
