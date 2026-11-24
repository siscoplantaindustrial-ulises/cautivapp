/** mesas-y-sesiones S4 S6 S9 S11: pure helpers of the diner flow (storage is injected, no DOM needed). */
export const CLAVE_DISPOSITIVO = "mesa:dispositivo";
export const CLAVE_ACCESO = "mesa:acceso";
export const RUTA_MESA = "/mesa";
export const RUTA_CARTA = "/carta";

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type Acceso = { qrId: string; token: string };

const DISPOSITIVO = /^[A-Za-z0-9_-]{16,64}$/;

export const codigoValido = (s: string): boolean => /^\d{6}$/.test(s);
export const soloDigitos = (s: string): string => s.replace(/\D/g, "").slice(0, 6);

/** The browser id sent on join: created once, kept in storage. Without storage it is per call. */
/**
 * A random device id (S11). Uses `getRandomValues`, not `randomUUID`: browsers only expose
 * `randomUUID` in secure contexts (HTTPS or localhost), and the bar's phones may reach a
 * dev server over plain http on the local network.
 */
export function nuevoDispositivo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function dispositivoDe(almacen: Almacen | null, generar: () => string): string {
  const guardado = almacen?.getItem(CLAVE_DISPOSITIVO) ?? null;
  if (guardado !== null && DISPOSITIVO.test(guardado)) return guardado;
  const id = generar();
  try {
    almacen?.setItem(CLAVE_DISPOSITIVO, id);
  } catch {
    /* private mode: the id just does not persist */
  }
  return id;
}

/** S11: one access per device; the last table joined replaces the previous one. */
export function guardarAcceso(almacen: Almacen | null, acceso: Acceso): void {
  try {
    almacen?.setItem(CLAVE_ACCESO, JSON.stringify(acceso));
  } catch {
    /* ignore */
  }
}

export function leerAcceso(almacen: Almacen | null): Acceso | null {
  const raw = almacen?.getItem(CLAVE_ACCESO) ?? null;
  if (raw === null) return null;
  try {
    const x = JSON.parse(raw) as Record<string, unknown>;
    return typeof x?.qrId === "string" && typeof x.token === "string" ? { qrId: x.qrId, token: x.token } : null;
  } catch {
    return null;
  }
}

export function borrarAcceso(almacen: Almacen | null): void {
  try {
    almacen?.removeItem(CLAVE_ACCESO);
  } catch {
    /* ignore */
  }
}

export type VistaLanding = "cargando" | "no_encontrada" | "carta" | "mesa" | "codigo";

/**
 * Which screen the QR landing shows. `mesa` is the result of `mesas:sesion` for the stored access
 * (`undefined` while loading or when there is nothing to query).
 */
export function vistaLanding(
  mesa: { numero: number; abierta: boolean } | null | undefined,
  acceso: Acceso | null,
  sesion: unknown,
): VistaLanding {
  if (mesa === undefined) return "cargando";
  if (mesa === null) return "no_encontrada";
  if (!mesa.abierta) return "carta";
  if (acceso === null) return "codigo";
  if (sesion === undefined) return "cargando";
  return sesion === null ? "codigo" : "mesa";
}

export type ResultadoUnirse = { ok: true; token: string } | { ok: false; motivo: string; mensaje: string };

export function resolverIngreso(r: ResultadoUnirse): { tipo: "ok"; token: string } | { tipo: "error"; mensaje: string } {
  return r.ok ? { tipo: "ok", token: r.token } : { tipo: "error", mensaje: r.mensaje };
}
