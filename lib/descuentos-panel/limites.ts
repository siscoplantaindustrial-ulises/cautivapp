import { centavosATexto, parsearPesos } from "@/lib/carta/dinero";

/** Una fila del formulario de límites: lo que escribe la persona, como texto. */
export type FilaLimite = { rol: string; nombre: string; porcentaje: string; monto: string };

export type LimiteRolEnvio = { rol: string; porcentajeMax?: number; montoMax?: number };

type Resultado = { ok: true; valor: { activo: boolean; roles: LimiteRolEnvio[] } } | { ok: false; mensaje: string };

/** Lo que devuelve `configuracion:limitesDescuento` por rol → filas de texto para el formulario. */
export function filasDeLimites(roles: { rol: string; nombre: string; porcentajeMax: number | null; montoMax: number | null }[]): FilaLimite[] {
  return roles.map((r) => ({
    rol: r.rol,
    nombre: r.nombre,
    porcentaje: r.porcentajeMax === null ? "" : String(r.porcentajeMax).replace(".", ","),
    monto: r.montoMax === null ? "" : centavosATexto(r.montoMax),
  }));
}

/** Porcentaje 1–100 con hasta dos decimales; `null` si no sirve. */
function parsearTope(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const n = Number(limpio);
  return n >= 1 && n <= 100 ? n : null;
}

/** Valida las filas y arma lo que espera `guardarLimitesDescuento`; las filas vacías no limitan a ese rol. */
export function convertirLimites(activo: boolean, filas: FilaLimite[]): Resultado {
  const roles: LimiteRolEnvio[] = [];
  for (const f of filas) {
    const entrada: LimiteRolEnvio = { rol: f.rol };
    if (f.porcentaje.trim() !== "") {
      const p = parsearTope(f.porcentaje);
      if (p === null) return { ok: false, mensaje: `${f.nombre}: el porcentaje máximo va de 1 a 100.` };
      entrada.porcentajeMax = p;
    }
    if (f.monto.trim() !== "") {
      const m = parsearPesos(f.monto);
      if (m === null || m <= 0) return { ok: false, mensaje: `${f.nombre}: el monto máximo tiene que ser mayor a cero.` };
      entrada.montoMax = m;
    }
    if (entrada.porcentajeMax !== undefined || entrada.montoMax !== undefined) roles.push(entrada);
  }
  return { ok: true, valor: { activo, roles } };
}
