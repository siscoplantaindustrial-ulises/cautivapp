import { formatearPesos } from "@/lib/carta/dinero";

/** "15 %" o "$ 1.500" (el monto viene en centavos). */
export function etiquetaValor(tipo: "porcentaje" | "monto", valor: number): string {
  return tipo === "porcentaje" ? `${String(valor).replace(".", ",")} %` : formatearPesos(valor);
}

/** A qué se aplica: la cuenta entera o el nombre del ítem. */
export function etiquetaObjetivo(alcance: "sesion" | "item", itemNombre: string | null): string {
  if (alcance === "sesion") return "Toda la cuenta";
  return itemNombre ?? "Un ítem";
}

/** Con conflicto solo se puede rechazar. */
export function puedeAprobar(fila: { aprobable: boolean }): boolean {
  return fila.aprobable;
}
