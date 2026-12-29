/** mesas-y-sesiones S4 S6 S9 S11: pure helpers of the diner flow (storage is injected, no DOM needed). */
export const CLAVE_DISPOSITIVO = "mesa:dispositivo";
export const CLAVE_ACCESO = "mesa:acceso";
export const RUTA_MESA = "/mesa";
export const RUTA_CARTA = "/carta";

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type Acceso = { qrId: string; token: string };

const DISPOSITIVO = /^[A-Za-z0-9_-]{16,64}$/;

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

export type EstadoAcceso = "pendiente" | "activo" | "rechazado" | "vencido" | "revocado";
/** `mesas:estadoAcceso` result: `undefined` while loading, `null` when the token is unknown. */
export type RespuestaEstado = { estado: EstadoAcceso } | null | undefined;

export type VistaLanding = "cargando" | "no_encontrada" | "mesa" | "entrar";

/**
 * Which screen the QR landing shows. `estado` is `mesas:estadoAcceso` for the stored access
 * (`undefined` while loading or when there is nothing to query). A dead or missing access enters again (`entrar`),
 * also on a free table: entering opens it.
 */
export function vistaLanding(
  mesa: { numero: number } | null | undefined,
  acceso: Acceso | null,
  estado: RespuestaEstado,
): VistaLanding {
  if (mesa === undefined) return "cargando";
  if (mesa === null) return "no_encontrada";
  if (acceso === null) return "entrar";
  if (estado === undefined) return "cargando";
  return estado?.estado === "activo" ? "mesa" : "entrar";
}

export type VistaMesa = "vacio" | "cargando" | "datos" | "termino";

/** `/mesa`: data only with a session. */
export function vistaMesa(acceso: Acceso | null, sesion: unknown, estado: RespuestaEstado): VistaMesa {
  if (acceso === null) return "vacio";
  if (sesion !== undefined && sesion !== null) return "datos";
  return sesion === undefined || estado === undefined ? "cargando" : "termino";
}

export type ResultadoSolicitud = { ok: true; token: string } | { ok: false; motivo: string; mensaje: string };

/** `clave`: the table has consumption and asks this device for its key (R15). */
export function resolverSolicitud(r: ResultadoSolicitud): { tipo: "ok"; token: string } | { tipo: "clave" | "error"; mensaje: string } {
  if (r.ok) return { tipo: "ok", token: r.token };
  return { tipo: r.motivo.startsWith("clave") ? "clave" : "error", mensaje: r.mensaje };
}
