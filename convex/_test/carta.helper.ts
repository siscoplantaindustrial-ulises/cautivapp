import { makeFunctionReference } from "convex/server";
import type { Id } from "../_generated/dataModel";
import type { Fixture } from "./access.fixture";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
const act = <R = unknown>(name: string) => makeFunctionReference<"action", Args, R>(name);

export type Updated = { sobrescribio: boolean; version: number };

/** Public API of carta-admin, by name (the generated `api` is regenerated separately). */
export const carta = {
  sectores: { listar: qry<{ _id: Id<"productionSectors">; nombre: string }[]>("sectores:listar"), asegurar: mut<{ _id: Id<"productionSectors">; nombre: string }[]>("sectores:asegurar") },
  categories: {
    listar: qry<{ _id: Id<"categories">; nombre: string; orden: number; activa: boolean; version: number }[]>("categories:listar"),
    crear: mut<{ id: Id<"categories"> }>("categories:crear"),
    actualizar: mut<Updated>("categories:actualizar"),
    reordenar: mut("categories:reordenar"),
    setActiva: mut("categories:setActiva"),
    eliminar: mut("categories:eliminar"),
  },
  products: {
    listar: qry<
      { _id: Id<"products">; nombre: string; precio: number; orden: number; activo: boolean; disponible: boolean; agotadoHasta: number | null; fotoUrl: string | null; version: number }[]
    >("products:listar"),
    crear: mut<{ id: Id<"products"> }>("products:crear"),
    actualizar: mut<Updated>("products:actualizar"),
    reordenar: mut("products:reordenar"),
    setActivo: mut("products:setActivo"),
    eliminar: mut("products:eliminar"),
  },
  modifiers: {
    listarPorProducto: qry<{ _id: Id<"modifierGroups">; nombre: string; opciones: { _id: Id<"modifierOptions">; nombre: string; precioAdicional: number; activa: boolean }[] }[]>("modifiers:listarPorProducto"),
    crearGrupo: mut<{ id: Id<"modifierGroups"> }>("modifiers:crearGrupo"),
    actualizarGrupo: mut<Updated>("modifiers:actualizarGrupo"),
    eliminarGrupo: mut("modifiers:eliminarGrupo"),
    crearOpcion: mut<{ id: Id<"modifierOptions"> }>("modifiers:crearOpcion"),
    actualizarOpcion: mut<Updated>("modifiers:actualizarOpcion"),
    setOpcionActiva: mut("modifiers:setOpcionActiva"),
    eliminarOpcion: mut("modifiers:eliminarOpcion"),
  },
  disponibilidad: {
    marcarAgotado: mut("disponibilidad:marcarAgotado"),
    marcarDisponible: mut("disponibilidad:marcarDisponible"),
  },
  aumento: {
    vistaPrevia: qry<AumentoFila[]>("aumento:vistaPreviaAumento"),
    aplicar: mut<{ cambiados: number; filas: AumentoFila[] }>("aumento:aplicarAumento"),
  },
  fotos: {
    generarUrlSubida: mut<string>("fotos:generarUrlSubida"),
    asignarFoto: act("fotos:asignarFoto"),
  },
};

export type AumentoFila = { productId: Id<"products">; nombre: string; categoryId: Id<"categories">; precioAntes: number; precioDespues: number };

export async function sectorIds(f: Fixture) {
  const list = await f.as("dueno").mutation(carta.sectores.asegurar, {});
  return Object.fromEntries(list.map((s) => [s.nombre, s._id])) as Record<"cocina" | "parrilla" | "barra", Id<"productionSectors">>;
}

export async function categoria(f: Fixture, nombre = "Platos") {
  return (await f.as("dueno").mutation(carta.categories.crear, { nombre })).id;
}

/**
 * Creates a product through `products.crear`. S11: a new product needs a sector, so without
 * `sectores` it gets barra. `sectores: []` stands for a legacy product saved before S11: it is
 * created with a sector and then emptied directly in the database (the API refuses it).
 */
export async function producto(
  f: Fixture,
  categoryId: Id<"categories">,
  extra: Record<string, unknown> = {},
) {
  const legacy = Array.isArray(extra.sectores) && extra.sectores.length === 0;
  const sectores = extra.sectores === undefined || legacy ? [(await sectorIds(f)).barra] : extra.sectores;
  const r = await f.as("dueno").mutation(carta.products.crear, {
    categoryId,
    nombre: "Milanesa",
    precio: 85000,
    etiquetas: [],
    ...extra,
    sectores,
  });
  if (legacy) await f.t.run((ctx) => ctx.db.patch(r.id, { sectores: [] }));
  return r.id;
}

export const auditRows = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());
export const getDoc = <T extends "categories" | "products" | "modifierGroups" | "modifierOptions">(f: Fixture, table: T, id: Id<T>) =>
  f.t.run((ctx) => ctx.db.get(id));
