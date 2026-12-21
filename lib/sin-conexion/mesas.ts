import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { aperturaDe, sesionLocal, type AperturaPendiente, type Cola } from "./cola";

type MesaSalon = FunctionReturnType<typeof api.salon.mesas>[number];
type VistaMesa = NonNullable<FunctionReturnType<typeof api.comandas.mesa>>;

/** The table as the server will have it when the waiting opening goes out. */
const sesionDeApertura = (a: AperturaPendiente) => ({
  _id: sesionLocal(a.clave) as NonNullable<MesaSalon["sesion"]>["_id"],
  comensales: a.comensales,
  referencia: a.referencia.trim() === "" ? null : a.referencia.trim(),
  abiertaEn: a.creadoEn,
});

/** "Mis mesas" with the tables opened on this device that the server does not know yet. What the server says always wins. */
export function conAperturas(mesas: readonly MesaSalon[], cola: Cola): MesaSalon[] {
  return mesas.map((m) => {
    const a = m.sesion === null ? aperturaDe(cola, m._id) : null;
    if (a === null) return m;
    return { ...m, estado: "ocupada", sesion: { ...sesionDeApertura(a), dispositivos: 0, pendientes: 0, listos: 0, llamados: 0, llamadosMotivos: [] } };
  });
}

/**
 * The table screen: the server's view (live or the last copy), else what "Mis mesas" knows about the table, plus the
 * waiting opening. `undefined` while nothing is known about it.
 */
export function vistaConApertura(vista: VistaMesa | null | undefined, mesaId: string, mesas: readonly MesaSalon[] | undefined, cola: Cola): VistaMesa | null | undefined {
  if (vista === null) return null;
  const a = aperturaDe(cola, mesaId);
  if (vista !== undefined) return vista.sesion === null && a !== null ? { ...vista, sesion: sesionDeApertura(a), items: [] } : vista;
  const mesa = mesas?.find((m) => m._id === mesaId);
  if (mesa === undefined) return undefined;
  const base = { mesa: { _id: mesa._id, numero: mesa.numero, sector: mesa.sector }, items: [], libres: [] };
  if (mesa.sesion !== null) {
    const { _id, comensales, referencia, abiertaEn } = mesa.sesion;
    return { ...base, sesion: { _id, comensales, referencia, abiertaEn } };
  }
  return { ...base, sesion: a === null ? null : sesionDeApertura(a) };
}
