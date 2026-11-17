/** "dd/mm/aaaa hh:mm:ss" on the clock of `zona` (the bar's, never the device's). */
export function formatearFecha(ms: number, zona: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const p = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  const hora = String(Number(p("hour")) % 24).padStart(2, "0");
  return `${p("day")}/${p("month")}/${p("year")} ${hora}:${p("minute")}:${p("second")}`;
}

export interface TextosDetalle {
  /** Label per field name; unknown names are humanized. */
  claves: Readonly<Record<string, string>>;
  /** Label per known value (estados, permisos…); unknown values are shown as they are. */
  valores: Readonly<Record<string, string>>;
  si: string;
  no: string;
  sinValor: string;
}

export interface FilaDetalle {
  clave: string;
  texto: string;
}

/** Ids and secret-looking fields are internal: never shown. */
const OCULTA = /(^id$|Id$|token|secret|password|authorization)/i;

/** "rolClave" → "Rol clave". */
export function humanizar(clave: string): string {
  const texto = clave
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function escalar(valor: unknown, t: TextosDetalle): string {
  if (valor === null || valor === undefined) return t.sinValor;
  if (typeof valor === "boolean") return valor ? t.si : t.no;
  if (typeof valor === "number") return String(valor);
  if (typeof valor === "string") return valor === "" ? t.sinValor : (t.valores[valor] ?? valor);
  return t.sinValor;
}

function recorrer(valor: unknown, prefijo: string, t: TextosDetalle, out: FilaDetalle[]): void {
  if (Array.isArray(valor)) {
    const simples = valor.every((x) => x === null || typeof x !== "object");
    out.push({
      clave: prefijo,
      texto: valor.length === 0 ? t.sinValor : simples ? valor.map((x) => escalar(x, t)).join(", ") : t.sinValor,
    });
    return;
  }
  if (valor !== null && typeof valor === "object") {
    for (const [k, inner] of Object.entries(valor as Record<string, unknown>)) {
      if (OCULTA.test(k)) continue;
      const etiqueta = t.claves[k] ?? humanizar(k);
      recorrer(inner, prefijo === "" ? etiqueta : `${prefijo} › ${etiqueta}`, t, out);
    }
    return;
  }
  out.push({ clave: prefijo, texto: escalar(valor, t) });
}

/**
 * `antes` / `después` of an audit row as readable label → value pairs. Nothing
 * (null) gives no rows; internal ids and secret-looking fields are dropped.
 */
export function filasDetalle(valor: unknown, t: TextosDetalle): FilaDetalle[] {
  if (valor === null || valor === undefined) return [];
  const out: FilaDetalle[] = [];
  recorrer(valor, "", t, out);
  return out;
}
