"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { api } from "@/convex/_generated/api";
import { AumentoMasivo } from "./aumento";
import { Categorias } from "./categorias";
import { Productos } from "./productos";

/**
 * Panel > Carta. Los controles de edición se muestran con `products.write` y los de
 * disponibilidad con `products.availability`; el servidor sigue siendo quien decide.
 */
export function PantallaCarta({ copy, zonaHoraria }: { copy: BarCopy; zonaHoraria: string }) {
  const textos = copy.carta;
  const permisos = useAcceso()?.permisos ?? [];
  const puedeEditar = permisos.includes("products.write");
  const puedeDisponibilidad = permisos.includes("products.availability");
  const categorias = useQuery(api.categories.listar);
  const productos = useQuery(api.products.listar, {});
  const sectores = useQuery(api.sectores.listar);
  const [elegida, setElegida] = useState<string | undefined>(undefined);

  const cargando = categorias === undefined || productos === undefined || sectores === undefined;
  const categoria = categorias?.find((c) => c._id === elegida) ?? categorias?.[0];

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{textos.titulo}</h1>
          <p className="text-text-muted">{textos.intro}</p>
          {!puedeEditar && <p className="text-text-muted">{textos.soloLectura}</p>}
        </div>
        {puedeEditar && categorias && <AumentoMasivo categorias={categorias} copy={copy} />}
      </header>
      {cargando ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
          <Categorias
            categorias={categorias}
            seleccionada={categoria?._id}
            onSeleccionar={setElegida}
            copy={copy}
            puedeEditar={puedeEditar}
          />
          {categoria && (
            <Productos
              key={categoria._id}
              categoria={categoria}
              categorias={categorias}
              productos={productos.filter((p) => p.categoryId === categoria._id)}
              sectores={sectores}
              copy={copy}
              zonaHoraria={zonaHoraria}
              puedeEditar={puedeEditar}
              puedeDisponibilidad={puedeDisponibilidad}
            />
          )}
        </div>
      )}
    </>
  );
}
