"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, campo } from "@/components/acceso/estilos";
import { api } from "@/convex/_generated/api";
import { buscarProductos } from "@/lib/carta/buscar";
import { AumentoMasivo } from "./aumento";
import { AccionesCategoria, Categorias } from "./categorias";
import { EditorProducto } from "./editor";
import { Productos } from "./productos";

/**
 * Panel > Carta. La lista solo muestra nombre, precio y estado; el resto aparece al pedirlo.
 * Los controles de edición se muestran con `products.write` y los de disponibilidad con
 * `products.availability`; el servidor sigue siendo quien decide.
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
  /** Id del plato abierto en el panel lateral, o "nuevo". */
  const [abierto, setAbierto] = useState<string | null>(null);
  const buscando = busqueda.trim() !== "";

  const cargando = categorias === undefined || productos === undefined || sectores === undefined;
  const categoria = categorias?.find((c) => c._id === elegida) ?? categorias?.[0];
  const listados = !productos
    ? []
    : buscando
      ? buscarProductos(productos, busqueda)
      : productos.filter((p) => p.categoryId === categoria?._id);
  const enEdicion = productos?.find((p) => p._id === abierto);

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="cartel mr-auto w-full text-3xl sm:w-auto lg:text-4xl">{textos.titulo}</h1>
        {!cargando && (
          <input
            type="search"
            className={`${campo} order-last sm:order-none sm:w-72`}
            aria-label={textos.buscar.etiqueta}
            placeholder={textos.buscar.placeholder}
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        )}
        {puedeEditar && (
          <div className="flex w-full gap-2 sm:w-auto [&>button]:flex-1 [&>button]:px-4">
            {puedeEditar && categorias && <AumentoMasivo categorias={categorias} copy={copy} />}
            {puedeEditar && categoria && (
              <button type="button" className={botonPrincipal} onClick={() => setAbierto("nuevo")}>
                {textos.productos.nuevo}
              </button>
            )}
          </div>
        )}
      </header>
      {!puedeEditar && <p className="text-text-muted">{textos.soloLectura}</p>}
      {cargando ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <Categorias
            categorias={categorias}
            productos={productos}
            seleccionada={buscando ? undefined : categoria?._id}
            onSeleccionar={(id) => {
              setElegida(id);
              setBusqueda("");
            }}
            copy={copy}
            puedeEditar={puedeEditar}
          />
          {(categoria || buscando) && (
            <Productos
              key={buscando ? "busqueda" : categoria!._id}
              titulo={buscando ? textos.productos.resultados : categoria!.nombre}
              productos={listados}
              vacio={buscando ? textos.buscar.sinResultados : textos.productos.vacio}
              // Mientras se busca se ve solo una parte: mover mandaría ids incompletos.
              categoriaId={buscando ? undefined : categoria!._id}
              categorias={categorias}
              sectores={sectores}
              copy={copy}
              zonaHoraria={zonaHoraria}
              puedeEditar={puedeEditar}
              puedeDisponibilidad={puedeDisponibilidad}
              abierto={enEdicion?._id}
              onAbrir={setAbierto}
              acciones={
                puedeEditar && !buscando && categoria ? (
                  <AccionesCategoria key={categoria._id} categoria={categoria} categorias={categorias} copy={copy} />
                ) : null
              }
            />
          )}
        </div>
      )}
      {!cargando && categoria && (enEdicion || (abierto === "nuevo" && puedeEditar)) && (
        <EditorProducto
          key={enEdicion?._id ?? "nuevo"}
          producto={enEdicion}
          categorias={categorias}
          sectores={sectores}
          categoriaInicial={enEdicion?.categoryId ?? categoria._id}
          copy={copy}
          puedeEditar={puedeEditar}
          onCerrar={() => setAbierto(null)}
        />
      )}
    </div>
  );
}
