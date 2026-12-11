import { montoDescuento, type Descuento } from "./totales";
import { wallClock } from "./tiempo";

/**
 * promos (docs/features/promos.md, ADR-013): the pure engine. No Convex I/O: the callers (T2: the
 * mesa order paths) read the promos, the session's units and the bar's zone, and pass them in.
 * Money is integer cents, same unit as prices; rounding is `montoDescuento` of descuentos-puntuales.
 */

export type TipoPromo = "porcentaje" | "monto" | "dosPorUno" | "libre";
/** The types the automatic engine applies: a `libre` never is (it is loaded explicitly, ADR-013). */
export type TipoPromoAutomatica = Exclude<TipoPromo, "libre">;
export type AlcancePromo = "producto" | "categoria" | "cuenta";
export type EstadoPromo = "borrador" | "activa" | "pausada" | "vencida";

/** What the engine needs of a promo. Ids are compared as strings. */
export type PromoMotor = {
  id: string;
  tipo: TipoPromo;
  valor: number;
  alcance: AlcancePromo;
  productIds?: readonly string[];
  categoryIds?: readonly string[];
  /** "YYYY-MM-DD" in the bar's zone, both days inclusive. */
  vigenciaDesde: string;
  vigenciaHasta: string;
  /** Weekdays, 0 = domingo. */
  dias: readonly number[];
  /** "HH:MM" in the bar's zone; the end minute is inclusive. */
  horaDesde: string;
  horaHasta: string;
  /** Cap in bonified UNITS over the whole validity. */
  limiteUsos?: number;
  usosUsados: number;
  estado: EstadoPromo;
  creadoEn: number;
};

export type ItemPromo = { productId: string; categoryId: string; precioUnitario: number; cantidad: number };

export type ResultadoPromo = {
  promoId: string;
  /** Discount of each unit, in order (length = `cantidad`). */
  descuentoPorUnidad: number[];
  descuentoTotal: number;
  /** Units that got a discount: what T2 adds to `usosUsados` (L3d). */
  unidadesBonificadas: number;
};

const MIN_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FECHA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * S2 R3 (L3e): whether the promo's day, window and validity hold at `ahora`, in the bar's zone.
 * The weekday and the validity days are the bar's calendar day (not shifted by `cierreDia`). The
 * window is compared by the minute and its end is inclusive: 20:00-23:00 applies from 20:00:00 to
 * 23:00:59 and not at 23:01. A window never crosses midnight (`horaDesde` < `horaHasta`).
 */
export function enFranja(p: Pick<PromoMotor, "vigenciaDesde" | "vigenciaHasta" | "dias" | "horaDesde" | "horaHasta">, ahora: number, zonaHoraria: string): boolean {
  if (!esDiaDePromo(p, ahora, zonaHoraria)) return false;
  const w = wallClock(ahora, zonaHoraria);
  const minuto = w.h * 60 + w.mi;
  return minuto >= minutos(p.horaDesde) && minuto <= minutos(p.horaHasta);
}

/**
 * S12: whether `ahora` falls on a day the promo runs: the bar's calendar day (in `zonaHoraria`) is inside the
 * validity and its weekday is in `dias`. The time window is NOT checked (the diner's Hoy lists all of today's promos).
 */
export function esDiaDePromo(p: Pick<PromoMotor, "vigenciaDesde" | "vigenciaHasta" | "dias">, ahora: number, zonaHoraria: string): boolean {
  const w = wallClock(ahora, zonaHoraria);
  const dos = (n: number) => String(n).padStart(2, "0");
  const fecha = `${w.y}-${dos(w.m)}-${dos(w.d)}`;
  if (fecha < p.vigenciaDesde || fecha > p.vigenciaHasta) return false;
  return p.dias.includes(new Date(Date.UTC(w.y, w.m - 1, w.d)).getUTCDay());
}

/** Whether the promo covers the product (S1 alcance; S7: `cuenta` covers every item). */
export function cubre(p: Pick<PromoMotor, "alcance" | "productIds" | "categoryIds">, productId: string, categoryId: string): boolean {
  if (p.alcance === "cuenta") return true;
  if (p.alcance === "producto") return p.productIds?.includes(productId) === true;
  return p.categoryIds?.includes(categoryId) === true;
}

/**
 * Whether an item of `productId` loaded at `ahora` is counted by this 2x1: the promo is a 2x1 with uses left, covers the
 * product and is inside its day and window. The caller has already kept only `activa`, not deleted promos. Used by the
 * mesa load (`promosDosPorUno` of the item) and by the comanda hint, so both agree.
 */
export function dosPorUnoAplica(
  p: Pick<PromoMotor, "tipo" | "alcance" | "productIds" | "categoryIds" | "vigenciaDesde" | "vigenciaHasta" | "dias" | "horaDesde" | "horaHasta" | "limiteUsos" | "usosUsados">,
  productId: string,
  categoryId: string,
  ahora: number,
  zonaHoraria: string,
): boolean {
  const conUsos = p.limiteUsos === undefined || p.limiteUsos - p.usosUsados > 0;
  return p.tipo === "dosPorUno" && conUsos && cubre(p, productId, categoryId) && enFranja(p, ahora, zonaHoraria);
}

/**
 * The discount of each of `cantidad` units of one price under one promo, ignoring day and window.
 * 2x1 (L3c): counting `previas` units of the same product already counted in the session, every
 * even-numbered unit is free. `restantes` (S8) caps the units that get a discount, first units first.
 */
export function descuentosPorUnidad(
  p: Pick<PromoMotor, "tipo" | "valor">,
  precioUnitario: number,
  cantidad: number,
  previas = 0,
  restantes = Infinity,
): number[] {
  let bonificadas = 0;
  const out: number[] = [];
  for (let k = 0; k < cantidad; k++) {
    let d = 0;
    if (p.tipo === "libre") d = 0;
    else if (p.tipo === "dosPorUno") d = (previas + k + 1) % 2 === 0 ? precioUnitario : 0;
    else d = Math.min(precioUnitario, montoDescuento(precioUnitario, { tipo: p.tipo, valor: p.valor }));
    if (d > 0 && bonificadas < restantes) bonificadas += 1;
    else d = 0;
    out.push(d);
  }
  return out;
}

const suma = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * S2-S4 S6-S8 S10: the promo that wins for one item, or `null`. Only `activa` promos in their day,
 * window and validity that cover the item and have uses left are candidates; promos never stack (S3):
 * the one with the biggest money benefit on THIS item wins (L3b), ties go to the oldest (`creadoEn`),
 * then the smaller id. `unidadesPrevias2x1`: units of the same product in the session that a 2x1
 * already counted. `bonificadoAnfitrion`: the item has the anfitrión 100 % bonus (S10), so no promo.
 */
export function evaluarPromo(args: {
  promos: readonly PromoMotor[];
  item: ItemPromo;
  ahora: number;
  zonaHoraria: string;
  unidadesPrevias2x1?: number;
  bonificadoAnfitrion?: boolean;
}): ResultadoPromo | null {
  const { item } = args;
  if (args.bonificadoAnfitrion === true || item.cantidad <= 0 || item.precioUnitario <= 0) return null;
  let mejor: { promo: PromoMotor; resultado: ResultadoPromo } | null = null;
  for (const p of args.promos) {
    if (p.tipo === "libre" || p.estado !== "activa" || !cubre(p, item.productId, item.categoryId) || !enFranja(p, args.ahora, args.zonaHoraria)) continue;
    const restantes = p.limiteUsos === undefined ? Infinity : p.limiteUsos - p.usosUsados;
    if (restantes <= 0) continue;
    const porUnidad = descuentosPorUnidad(p, item.precioUnitario, item.cantidad, args.unidadesPrevias2x1 ?? 0, restantes);
    const total = suma(porUnidad);
    if (total <= 0) continue;
    const gana =
      mejor === null ||
      total > mejor.resultado.descuentoTotal ||
      (total === mejor.resultado.descuentoTotal &&
        (p.creadoEn < mejor.promo.creadoEn || (p.creadoEn === mejor.promo.creadoEn && p.id < mejor.promo.id)));
    if (gana) {
      mejor = {
        promo: p,
        resultado: { promoId: p.id, descuentoPorUnidad: porUnidad, descuentoTotal: total, unidadesBonificadas: porUnidad.filter((d) => d > 0).length },
      };
    }
  }
  return mejor?.resultado ?? null;
}

/** The anfitrión bonus (reservas): an `aplicado` discount of origin `anfitrion` at 100 % over the item. */
export type DescuentoAnfitrion = {
  origen: string;
  estado: string;
  tipo: string;
  valor: number;
  itemsAfectados: readonly string[];
};

/** S10: true when the item has the anfitrión 100 % bonus, so it gets no promo (L3f: its use is given back). */
export function itemSinPromo(descuentos: readonly DescuentoAnfitrion[], itemId: string): boolean {
  return descuentos.some(
    (d) => d.origen === "anfitrion" && d.estado === "aplicado" && d.tipo === "porcentaje" && d.valor >= 100 && d.itemsAfectados.includes(itemId),
  );
}

/**
 * S4: the promo applies first and the staff discount goes over the price WITH promo. The staff
 * discount is `montoDescuento` of descuentos-puntuales (nearest cent) capped at what is left.
 */
export function componerConDescuento(
  item: Pick<ItemPromo, "precioUnitario" | "cantidad">,
  descuentoPromo: number,
  descuentoPersonal: Descuento | null,
) {
  const subtotalLista = item.precioUnitario * item.cantidad;
  const promo = Math.min(Math.max(descuentoPromo, 0), subtotalLista);
  const subtotalConPromo = subtotalLista - promo;
  const personal = descuentoPersonal === null ? 0 : Math.min(montoDescuento(subtotalConPromo, descuentoPersonal), subtotalConPromo);
  return { subtotalLista, descuentoPromo: promo, subtotalConPromo, descuentoPersonal: personal, total: subtotalConPromo - personal };
}

// ---------------------------------------------------------------- S11: validation, warnings, preview

/** Sanity caps of a promo: name length and usage limit. */
export const NOMBRE_PROMO_MAX = 80;
export const LIMITE_USOS_MAX = 1_000_000;

export const MENSAJES_PROMO = {
  nombre: "Poné un nombre para la promo.",
  nombreLargo: "El nombre de la promo puede tener hasta 80 caracteres.",
  porcentaje: "El porcentaje tiene que estar entre 1 y 100.",
  monto: "El monto tiene que ser un importe entero mayor a 0.",
  libreAlcance: "La libre se arma con productos o categorías, no con toda la cuenta.",
  libreSinLimite: "La libre no tiene límite de usos.",
  alcanceProductos: "Elegí al menos un producto.",
  alcanceCategorias: "Elegí al menos una categoría.",
  productoInexistente: "Alguno de los productos no existe.",
  categoriaInexistente: "Alguna de las categorías no existe.",
  fecha: "La vigencia tiene que tener fechas válidas (AAAA-MM-DD).",
  vigencia: "La vigencia termina antes de empezar.",
  dias: "Elegí al menos un día de la semana (0 a 6).",
  hora: "El horario tiene que ser HH:MM.",
  horario: "El horario tiene que empezar antes de terminar (no cruza la medianoche).",
  limite: "El límite de usos tiene que ser un número entero mayor a 0.",
  limiteAlto: "El límite de usos no puede superar 1.000.000.",
  noEncontrada: "La promo no existe.",
  vencidaNoSeEdita: "Una promo vencida no se puede editar.",
  vigenciaTerminada: "La vigencia de la promo ya terminó.",
  transicion: "Ese cambio de estado no está permitido.",
} as const;

export type EntradaPromo = Pick<
  PromoMotor,
  "tipo" | "alcance" | "vigenciaDesde" | "vigenciaHasta" | "dias" | "horaDesde" | "horaHasta"
> & { nombre: string; valor: number; productIds?: readonly string[]; categoryIds?: readonly string[]; limiteUsos?: number };

const fechaValida = (f: string) => {
  const m = FECHA_RE.exec(f);
  if (m === null) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};

/** S11: the first problem of a promo's own fields (ids existing is checked by the caller), or `null`. */
export function validarPromo(e: EntradaPromo): string | null {
  if (e.nombre.trim() === "") return MENSAJES_PROMO.nombre;
  if (e.nombre.trim().length > NOMBRE_PROMO_MAX) return MENSAJES_PROMO.nombreLargo;
  if (e.tipo === "porcentaje" && !(e.valor >= 1 && e.valor <= 100)) return MENSAJES_PROMO.porcentaje;
  if ((e.tipo === "monto" || e.tipo === "libre") && !(Number.isSafeInteger(e.valor) && e.valor > 0)) return MENSAJES_PROMO.monto;
  if (e.tipo === "libre" && e.alcance === "cuenta") return MENSAJES_PROMO.libreAlcance;
  if (e.tipo === "libre" && e.limiteUsos !== undefined) return MENSAJES_PROMO.libreSinLimite;
  if (e.alcance === "producto" && (e.productIds ?? []).length === 0) return MENSAJES_PROMO.alcanceProductos;
  if (e.alcance === "categoria" && (e.categoryIds ?? []).length === 0) return MENSAJES_PROMO.alcanceCategorias;
  if (!fechaValida(e.vigenciaDesde) || !fechaValida(e.vigenciaHasta)) return MENSAJES_PROMO.fecha;
  if (e.vigenciaDesde > e.vigenciaHasta) return MENSAJES_PROMO.vigencia;
  if (e.dias.length === 0 || e.dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return MENSAJES_PROMO.dias;
  if (!MIN_RE.test(e.horaDesde) || !MIN_RE.test(e.horaHasta)) return MENSAJES_PROMO.hora;
  if (minutos(e.horaDesde) >= minutos(e.horaHasta)) return MENSAJES_PROMO.horario;
  if (e.limiteUsos !== undefined && !(Number.isSafeInteger(e.limiteUsos) && e.limiteUsos > 0)) return MENSAJES_PROMO.limite;
  if (e.limiteUsos !== undefined && e.limiteUsos > LIMITE_USOS_MAX) return MENSAJES_PROMO.limiteAlto;
  return null;
}

/** S11: `borrador` -> `activa` -> `pausada` <-> `activa`; `activa` -> `vencida`. Nothing else. */
export const TRANSICIONES: Record<EstadoPromo, readonly EstadoPromo[]> = {
  borrador: ["activa"],
  activa: ["pausada", "vencida"],
  pausada: ["activa"],
  vencida: [],
};
export const transicionPermitida = (de: EstadoPromo, a: EstadoPromo) => TRANSICIONES[de].includes(a);

export type ProductoPromo = { id: string; nombre: string; categoryId: string; precio: number };

export type EjemploPromo = {
  productId: string;
  nombre: string;
  precioLista: number;
  /** Price of one unit alone under the promo (2x1: the first unit is full price). */
  precioUnaUnidad: number;
  /** What two units cost with the promo, and without it. */
  totalDosUnidades: number;
  totalDosUnidadesLista: number;
  /** One unit alone costs 0: the promo gives the product away. */
  gratis: boolean;
};

/** S11 "vista previa al guardar": example prices for each product the promo covers (day and window are ignored). */
export function vistaPrevia(e: Pick<EntradaPromo, "tipo" | "valor" | "alcance" | "productIds" | "categoryIds">, productos: readonly ProductoPromo[]): EjemploPromo[] {
  return productos
    .filter((p) => cubre(e, p.id, p.categoryId))
    .map((p) => {
      const una = suma(descuentosPorUnidad(e, p.precio, 1));
      const dos = suma(descuentosPorUnidad(e, p.precio, 2));
      return {
        productId: p.id,
        nombre: p.nombre,
        precioLista: p.precio,
        precioUnaUnidad: p.precio - una,
        totalDosUnidades: p.precio * 2 - dos,
        totalDosUnidadesLista: p.precio * 2,
        gratis: p.precio > 0 && p.precio - una <= 0,
      };
    });
}

export type AvisoPromo = { codigo: "superpuesta" | "regala"; mensaje: string; promoId?: string };

const seCruzan = (a0: number, a1: number, b0: number, b1: number) => a0 <= b1 && b0 <= a1;

/**
 * S11 "aviso al guardar": problems that do not block the save. `superpuesta`: another non-expired
 * promo shares a product, a weekday, a time and a validity day with this one (S3: the bigger one wins
 * on each item, which may not be what the owner meant). `regala`: one unit alone is left at 0.
 */
export function avisosPromo(
  e: EntradaPromo,
  otras: readonly (PromoMotor & { nombre: string })[],
  productos: readonly ProductoPromo[],
): AvisoPromo[] {
  const avisos: AvisoPromo[] = [];
  // A libre never competes in the engine nor gives a unit away by itself: nothing to warn about.
  if (e.tipo === "libre") return avisos;
  for (const ej of vistaPrevia(e, productos).filter((x) => x.gratis).slice(0, 3)) {
    avisos.push({ codigo: "regala", mensaje: `Esta promo deja "${ej.nombre}" gratis.` });
  }
  const cubiertos = productos.filter((p) => cubre(e, p.id, p.categoryId));
  for (const o of otras) {
    if (o.estado === "vencida" || o.tipo === "libre") continue;
    if (
      e.vigenciaDesde <= o.vigenciaHasta &&
      o.vigenciaDesde <= e.vigenciaHasta &&
      e.dias.some((d) => o.dias.includes(d)) &&
      seCruzan(minutos(e.horaDesde), minutos(e.horaHasta), minutos(o.horaDesde), minutos(o.horaHasta)) &&
      cubiertos.some((p) => cubre(o, p.id, p.categoryId))
    ) {
      avisos.push({ codigo: "superpuesta", mensaje: `Se superpone con la promo "${o.nombre}": en cada ítem gana la de mayor beneficio.`, promoId: o.id });
    }
  }
  return avisos;
}
