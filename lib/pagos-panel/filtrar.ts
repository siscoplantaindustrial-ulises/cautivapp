import { parsearPesos } from "@/lib/carta/dinero";

type PagoFiltrable = { monto: number; propina?: number; revision: string | null; pedido: { cliente: string } };

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/**
 * Client-side filter of the pagos list: free text matches the customer label
 * (case/accent-insensitive) or the exact amount ("12000", "12.000", "$12.000"),
 * with or without the tip;
 * `soloRevision` keeps only payments under review. Order is preserved.
 */
export function filtrarPagos<T extends PagoFiltrable>(pagos: readonly T[], busqueda: string, soloRevision: boolean): T[] {
  const texto = normalizar(busqueda);
  const centavos = texto === "" ? null : parsearPesos(busqueda);
  return pagos.filter((p) => {
    if (soloRevision && p.revision === null) return false;
    if (texto === "") return true;
    return normalizar(p.pedido.cliente).includes(texto) || (centavos !== null && (p.monto === centavos || p.monto + (p.propina ?? 0) === centavos));
  });
}
