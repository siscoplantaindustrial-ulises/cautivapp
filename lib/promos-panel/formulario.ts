import { MENSAJES_PROMO, validarPromo, type AlcancePromo, type EstadoPromo, type TipoPromo } from "@/convex/_lib/promos";
import { centavosATexto, parsearPesos } from "@/lib/carta/dinero";

/** promos S1 S11: el formulario del panel, como texto. Los días van 0 = domingo, igual que el servidor. */
export type FormPromo = {
  nombre: string;
  tipo: TipoPromo;
  /** Porcentaje (1-100) o pesos (en la libre, pesos por persona); vacío para 2x1. */
  valor: string;
  alcance: AlcancePromo;
  productIds: string[];
  categoryIds: string[];
  vigenciaDesde: string;
  vigenciaHasta: string;
  dias: number[];
  horaDesde: string;
  horaHasta: string;
  /** Vacío = sin tope. */
  limiteUsos: string;
};

/** Lo que reciben `promos:crear`, `actualizar` y `vistaPreviaPromo`. */
export type ValorPromo = {
  nombre: string;
  tipo: TipoPromo;
  valor?: number;
  alcance: AlcancePromo;
  productIds?: string[];
  categoryIds?: string[];
  vigenciaDesde: string;
  vigenciaHasta: string;
  dias: number[];
  horaDesde: string;
  horaHasta: string;
  limiteUsos?: number;
};

export type ResultadoPromo = { ok: true; valor: ValorPromo } | { ok: false; mensaje: string };

export const MENSAJES_FORM = {
  valorPorcentaje: MENSAJES_PROMO.porcentaje,
  valorMonto: MENSAJES_PROMO.monto,
  limite: MENSAJES_PROMO.limite,
} as const;

export const formVacio = (): FormPromo => ({
  nombre: "",
  tipo: "porcentaje",
  valor: "",
  alcance: "producto",
  productIds: [],
  categoryIds: [],
  vigenciaDesde: "",
  vigenciaHasta: "",
  dias: [],
  horaDesde: "",
  horaHasta: "",
  limiteUsos: "",
});

/** Una promo guardada → el formulario para editarla (el monto vuelve a pesos). */
export function formDePromo(p: {
  nombre: string;
  tipo: TipoPromo;
  valor: number;
  alcance: AlcancePromo;
  productIds: readonly string[];
  categoryIds: readonly string[];
  vigenciaDesde: string;
  vigenciaHasta: string;
  dias: readonly number[];
  horaDesde: string;
  horaHasta: string;
  limiteUsos: number | null;
}): FormPromo {
  return {
    nombre: p.nombre,
    tipo: p.tipo,
    valor: p.tipo === "dosPorUno" ? "" : p.tipo === "monto" || p.tipo === "libre" ? centavosATexto(p.valor) : String(p.valor).replace(".", ","),
    alcance: p.alcance,
    productIds: [...p.productIds],
    categoryIds: [...p.categoryIds],
    vigenciaDesde: p.vigenciaDesde,
    vigenciaHasta: p.vigenciaHasta,
    dias: [...p.dias],
    horaDesde: p.horaDesde,
    horaHasta: p.horaHasta,
    limiteUsos: p.limiteUsos === null ? "" : String(p.limiteUsos),
  };
}

/**
 * S11: convierte y valida lo evidente antes de llamar (mismas reglas y mensajes que el servidor, que vuelve a
 * validar todo, incluidos los productos y categorías). Devuelve el primer problema.
 */
export function convertirPromo(f: FormPromo): ResultadoPromo {
  let valor = 0;
  if (f.tipo === "porcentaje") {
    const n = /^\d+([.,]\d{1,2})?$/.test(f.valor.trim()) ? Number(f.valor.trim().replace(",", ".")) : Number.NaN;
    if (!(n >= 1 && n <= 100)) return { ok: false, mensaje: MENSAJES_FORM.valorPorcentaje };
    valor = n;
  } else if (f.tipo === "monto" || f.tipo === "libre") {
    const c = parsearPesos(f.valor);
    if (c === null || c <= 0) return { ok: false, mensaje: MENSAJES_FORM.valorMonto };
    valor = c;
  }
  // S5: la libre no tiene límite; el campo ni se muestra, así que no se lee.
  const limiteTexto = f.tipo === "libre" ? "" : f.limiteUsos.trim();
  let limiteUsos: number | undefined;
  if (limiteTexto !== "") {
    limiteUsos = /^\d+$/.test(limiteTexto) ? Number(limiteTexto) : Number.NaN;
    if (!Number.isSafeInteger(limiteUsos) || limiteUsos <= 0) return { ok: false, mensaje: MENSAJES_FORM.limite };
  }
  const productIds = f.alcance === "producto" ? f.productIds : undefined;
  const categoryIds = f.alcance === "categoria" ? f.categoryIds : undefined;
  const dias = [...new Set(f.dias)].sort((a, b) => a - b);
  const problema = validarPromo({
    nombre: f.nombre,
    tipo: f.tipo,
    valor,
    alcance: f.alcance,
    productIds,
    categoryIds,
    vigenciaDesde: f.vigenciaDesde,
    vigenciaHasta: f.vigenciaHasta,
    dias,
    horaDesde: f.horaDesde,
    horaHasta: f.horaHasta,
    limiteUsos,
  });
  if (problema !== null) return { ok: false, mensaje: problema };
  return {
    ok: true,
    valor: {
      nombre: f.nombre.trim(),
      tipo: f.tipo,
      ...(f.tipo === "dosPorUno" ? {} : { valor }),
      alcance: f.alcance,
      ...(productIds === undefined ? {} : { productIds }),
      ...(categoryIds === undefined ? {} : { categoryIds }),
      vigenciaDesde: f.vigenciaDesde,
      vigenciaHasta: f.vigenciaHasta,
      dias,
      horaDesde: f.horaDesde,
      horaHasta: f.horaHasta,
      ...(limiteUsos === undefined ? {} : { limiteUsos }),
    },
  };
}

const TODOS_ALCANCES: readonly AlcancePromo[] = ["producto", "categoria", "cuenta"];

/** Qué campos del formulario aplican a cada tipo: la libre (S5) no tiene límite y no se arma con toda la cuenta. */
export function camposDeTipo(tipo: TipoPromo): { valor: boolean; limite: boolean; alcances: readonly AlcancePromo[] } {
  return {
    valor: tipo !== "dosPorUno",
    limite: tipo !== "libre",
    alcances: tipo === "libre" ? ["producto", "categoria"] : TODOS_ALCANCES,
  };
}

/** Alterna un elemento de una lista de ids o de días. */
export const alternar = <T>(xs: readonly T[], x: T): T[] => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

// ------------------------------------------------------------------ estados (S11)

/** Acción del panel sobre el estado de una promo: a qué estado lleva. */
export type AccionEstado = "pausar" | "reanudar" | "vencer";

const ACCIONES: Record<EstadoPromo, readonly { accion: AccionEstado; destino: EstadoPromo }[]> = {
  // Legacy only (L10): nothing creates a `borrador` any more; saving it from the form activates it, so it has no action here.
  borrador: [],
  activa: [
    { accion: "pausar", destino: "pausada" },
    { accion: "vencer", destino: "vencida" },
  ],
  pausada: [{ accion: "reanudar", destino: "activa" }],
  vencida: [],
};

/** S11: las acciones de estado del panel: `activa`→`pausada`↔`activa`, `activa`→`vencida`. No hay "activar": guardar activa (L10). */
export const accionesDeEstado = (estado: EstadoPromo) => ACCIONES[estado];

/** Una `vencida` no se edita (el servidor devuelve CONFLICT). */
export const sePuedeEditar = (estado: EstadoPromo) => estado !== "vencida";

export const ORDEN_ESTADOS: readonly EstadoPromo[] = ["activa", "pausada", "borrador", "vencida"];

/** Las promos agrupadas por estado, en `ORDEN_ESTADOS`; conserva el orden recibido dentro de cada grupo. */
export function agruparPorEstado<T extends { estado: EstadoPromo }>(promos: readonly T[]): { estado: EstadoPromo; promos: T[] }[] {
  return ORDEN_ESTADOS.map((estado) => ({ estado, promos: promos.filter((p) => p.estado === estado) }));
}
