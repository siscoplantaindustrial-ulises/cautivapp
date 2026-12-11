import { formatearPesos } from "@/lib/carta/dinero";

/** El valor de una promo para mostrar: "15 %", "$ 500" o "2x1". */
export function etiquetaValorPromo(tipo: "porcentaje" | "monto" | "dosPorUno", valor: number): string {
  if (tipo === "dosPorUno") return "2x1";
  if (tipo === "monto") return formatearPesos(valor);
  return `${String(valor).replace(".", ",")} %`;
}

/** La línea de valor de la lista: "Porcentaje · 20 %"; la libre dice el monto por persona ("Libre · $ 12.000 por persona"). */
export function etiquetaListaPromo(
  tipos: Record<"porcentaje" | "monto" | "dosPorUno" | "libre", string>,
  porPersona: string,
  tipo: "porcentaje" | "monto" | "dosPorUno" | "libre",
  valor: number,
): string {
  return `${tipos[tipo]} · ${tipo === "libre" ? textoLibre(porPersona, valor) : etiquetaValorPromo(tipo, valor)}`;
}

/** Una plantilla de la libre con su monto por persona en `{monto}`. */
export const textoLibre = (plantilla: string, valor: number): string => plantilla.replace("{monto}", formatearPesos(valor));

/** Los días 0-6 (0 = domingo) en texto, de lunes a domingo: "Lun, Mar, Dom". */
export function etiquetaDias(dias: readonly number[], nombres: readonly string[]): string {
  const orden = [1, 2, 3, 4, 5, 6, 0];
  if (dias.length === 7) return nombres.join(", ");
  return orden.filter((d) => dias.includes(d)).map((d) => nombres[d]).join(", ");
}

/** Usos contra el tope: "3 de 50" o, sin tope, "3". Son unidades bonificadas (L3d). */
export function usosTexto(usados: number, limite: number | null, conTope: string, sinTope: string): string {
  return (limite === null ? sinTope : conTope).replace("{usados}", String(usados)).replace("{tope}", String(limite ?? ""));
}

/** RF2: la etiqueta de la promo aplicada a un ítem de la cuenta del personal, con el nombre y lo que descontó. */
export function textoEtiquetaPromo(plantilla: string, promo: { nombre: string; descuento: number }): string {
  return plantilla.replace("{nombre}", promo.nombre).replace("{monto}", formatearPesos(promo.descuento));
}

/** S11 vista previa: una línea de ejemplo, "1 unidad: $ 1.000 → $ 800". */
export function textoEjemplo(plantilla: string, lista: number, promo: number): string {
  return plantilla.replace("{lista}", formatearPesos(lista)).replace("{promo}", formatearPesos(promo));
}

/**
 * S11 (L10): what the save button says. A new promo, or a legacy `borrador`, goes live when saved ("Guardar y activar");
 * editing one that is already `activa` or `pausada` keeps its state, so it only says it saves the changes.
 */
export const textoGuardar = (f: { guardar: string; guardarCambios: string }, estado: string | null) =>
  estado === null || estado === "borrador" ? f.guardar : f.guardarCambios;
