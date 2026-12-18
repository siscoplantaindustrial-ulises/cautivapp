import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { accessError } from "./errors";

/** mesas-y-sesiones S1 + S7: helpers of the salon (sectors and tables). */

export const NUMERO_MAX = 999;
export const SECTOR_NOMBRE_MAX = 40;

export const SALON_MSG = {
  nombreVacio: "Poné un nombre.",
  nombreLargo: `El nombre puede tener hasta ${SECTOR_NOMBRE_MAX} caracteres.`,
  sectorRepetido: "Ya existe un sector con ese nombre.",
  sectorInactivo: "Ese sector no está activo.",
  numeroInvalido: `El número de mesa tiene que ser un entero entre 1 y ${NUMERO_MAX}.`,
  sectorConMesas: "El sector tiene mesas: pasalas a otro sector o eliminalas primero.",
  sinMesas: "Indicá al menos una mesa.",
  mesaRepetida: (n: number) => `Ya existe la mesa ${n}.`,
} as const;

/** R1: 16 random bytes, hex. Never derived from the table number. */
export function nuevoQrId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function nombreSector(nombre: string): { nombre: string; nombreClave: string } {
  const limpio = nombre.trim().replace(/\s+/g, " ");
  if (limpio === "") throw accessError("INVALID_INPUT", SALON_MSG.nombreVacio);
  if (limpio.length > SECTOR_NOMBRE_MAX) throw accessError("INVALID_INPUT", SALON_MSG.nombreLargo);
  return { nombre: limpio, nombreClave: limpio.toLocaleLowerCase("es") };
}

export function validarNumero(numero: number): void {
  if (!Number.isInteger(numero) || numero < 1 || numero > NUMERO_MAX) {
    throw accessError("INVALID_INPUT", SALON_MSG.numeroInvalido);
  }
}

/** A table may only point to an existing, active sector. */
export async function sectorAsignable(
  db: DatabaseReader,
  sectorId: Id<"salonSectors"> | undefined,
): Promise<Doc<"salonSectors"> | null> {
  if (sectorId === undefined) return null;
  const sector = await db.get(sectorId);
  if (sector === null || sector.eliminada === true) throw accessError("NOT_FOUND");
  if (!sector.activo) throw accessError("INVALID_INPUT", SALON_MSG.sectorInactivo);
  return sector;
}

/** eliminar-entidades S5: a soft-deleted table or sector does not exist for the panel, selectors, QR or devices. */
export function viva<T extends { eliminada?: boolean }>(fila: T | null): T {
  if (fila === null || fila.eliminada === true) throw accessError("NOT_FOUND");
  return fila;
}

/** The live table with that number, if any (`by_numero`); a deleted table does not hold its number. */
export function mesaPorNumero(db: DatabaseReader, numero: number) {
  return db
    .query("tables")
    .withIndex("by_numero", (q) => q.eq("numero", numero))
    .filter((q) => q.neq(q.field("eliminada"), true))
    .first();
}

/** The live sector with that `nombreClave`, if any; a deleted sector does not hold its name. */
export function sectorPorNombreClave(db: DatabaseReader, nombreClave: string) {
  return db
    .query("salonSectors")
    .withIndex("by_nombre_clave", (q) => q.eq("nombreClave", nombreClave))
    .filter((q) => q.neq(q.field("eliminada"), true))
    .first();
}
