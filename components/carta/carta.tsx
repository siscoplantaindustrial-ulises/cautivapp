"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { campo, etiqueta } from "@/components/acceso/estilos";
import { api } from "@/convex/_generated/api";
import { buscarProductos, categoriasConResultados } from "@/lib/carta/buscar";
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
  const [busqueda, setBusqueda] = useState("");
  const buscando = busqueda.trim() !== "";
  // S14: while searching, only matching products and the categories that still have one.
  const encontrados = productos ? buscarProductos(productos, busqueda) : [];
  const visibles = categorias ? (buscando ? categoriasConResultados(categorias, encontrados) : categorias) : [];

  const cargando = categorias === undefined || productos === undefined || sectores === undefined;
  const categoria = visibles.find((c) => c._id === elegida) ?? visibles[0];

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="cartel text-4xl">{textos.titulo}</h1>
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
        <>
        <label className={etiqueta}>
          {textos.buscar.etiqueta}
          <input
            type="search"
            className={campo}
            value={busqueda}
            placeholder={textos.buscar.placeholder}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </label>
        {buscando && visibles.length === 0 && (
          <p role="status" className="text-text-muted">
            {textos.buscar.sinResultados}
          </p>
        )}
        <div className="grid gap-8 lg:grid-cols-[minmax(16rem,18.5rem)_1fr] lg:gap-6 2xl:grid-cols-[22rem_1fr] 2xl:gap-8">
          <Categorias
            categorias={visibles}
            reordenable={!buscando}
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
              productos={encontrados.filter((p) => p.categoryId === categoria._id)}
              reordenable={!buscando}
              sectores={sectores}
              copy={copy}
              zonaHoraria={zonaHoraria}
              puedeEditar={puedeEditar}
              puedeDisponibilidad={puedeDisponibilidad}
            />
          )}
        </div>
        </>
      )}
    </>
  );
}
