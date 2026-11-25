import { formatearPesos, parsearPesos } from "@/lib/carta/dinero";

/** descuentos-puntuales T3: pure decisions of the waiter's discount UI. The server stays the authority. */
export const MOTIVO_MAX = 500;
export type TipoDescuento = "porcentaje" | "monto";
export type ErrorCampo = "porcentaje" | "monto" | "motivo" | "autorizador";

/** S7: percentage 1–100; a monto is typed in pesos and must be whole cents above 0. S3: motivo and authorizer required. */
export function validarDescuento(f: { tipo: TipoDescuento; valor: string; motivo: string; autorizadoPor: string }):
  | { ok: true; valor: number }
  | { ok: false; errores: { valor?: "porcentaje" | "monto"; motivo?: "motivo"; autorizadoPor?: "autorizador" } } {
  const errores: { valor?: "porcentaje" | "monto"; motivo?: "motivo"; autorizadoPor?: "autorizador" } = {};
  let valor = 0;
  if (f.tipo === "porcentaje") {
    const texto = f.valor.trim().replace(",", ".");
    valor = texto !== "" && /^\d+(\.\d+)?$/.test(texto) ? Number(texto) : NaN;
    if (!(valor >= 1 && valor <= 100)) errores.valor = "porcentaje";
  } else {
    const centavos = parsearPesos(f.valor);
    if (centavos === null || centavos <= 0) errores.valor = "monto";
    else valor = centavos;
  }
  const motivo = f.motivo.trim();
  if (motivo === "" || motivo.length > MOTIVO_MAX) errores.motivo = "motivo";
  if (f.autorizadoPor === "") errores.autorizadoPor = "autorizador";
  return Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, valor };
}

export const puedeDescontar = (permisos: readonly string[]) => permisos.includes("discounts.apply");
export const puedeAnularDescuentos = puedeDescontar;

/** Hidden on voided items and, when the screen knows it, on paid ones. */
export const puedeDescontarItem = (permisos: readonly string[], item: { anulado: boolean; pagado?: boolean }) =>
  puedeDescontar(permisos) && !item.anulado && item.pagado !== true;

export function textoValor(tipo: TipoDescuento, valor: number): string {
  return tipo === "porcentaje" ? `${String(valor).replace(".", ",")} %` : formatearPesos(valor);
}

/** S10: what to tell the waiter about the discount just sent, read from the live list. */
export function avisoDeResultado(lista: readonly { _id: string; estado: string }[], id: string | null): "pendiente" | "aplicado" | null {
  const d = id === null ? undefined : lista.find((x) => x._id === id);
  if (d === undefined) return null;
  return d.estado === "pendiente_aprobacion" ? "pendiente" : d.estado === "aplicado" ? "aplicado" : null;
}
