/**
 * Contract every establishment under `bars/<bar>/` must fulfil.
 * Components never hard-code brand names, colors or copy: they read them from here.
 */

import type { AuditAccion, AuditEntidad } from "../convex/_lib/auditCatalog";
import type { Permission } from "../convex/_lib/catalog";

export type Clima = "dia" | "noche";

/** Semantic color tokens. Components only know these names, never the values. */
export type ColorToken =
  | "bg"
  | "surface"
  | "text"
  | "text-muted"
  | "primary"
  | "on-primary"
  | "danger"
  | "success"
  | "info"
  | "ornament";

export type Paleta = Record<ColorToken, `#${string}`>;

export interface BarIdentity {
  /** Folder name under `bars/` and value of `BAR_ID`. */
  id: string;
  nombre: string;
  /** Short initials for the typographic logotype used until there is a real logo. */
  iniciales: string;
  /** IANA time zone of the tenant. The clima is computed with it, never with the device's. */
  zonaHoraria: string;
  idioma: string;
  moneda: string;
}

export interface BarTheme {
  colores: Record<Clima, Paleta>;
  /** Local times ("HH:MM", tenant time zone) when each clima starts. */
  horario: { dia: string; noche: string };
}

export type Icono = "olla" | "carta" | "mesa" | "pedir" | "cuenta";

export interface NavItem {
  label: string;
  href: string;
  icono?: Icono;
  /** False while the screen does not exist yet: rendered as a disabled item. */
  disponible: boolean;
  /** Permission that enables the item (docs/arquitectura.md matrix). No `permiso`: every active member sees it. */
  permiso?: Permission;
}

/** Codes of the access layer (convex/_lib/errors.ts) plus a catch-all, with a fallback message each. */
export type MensajesApi = Record<
  "UNAUTHENTICATED" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID_INPUT" | "INVALID_TRANSITION" | "INTERNAL" | "otro",
  string
>;

export interface TextosPermisos {
  /** One label per catalog permission: adding a permission without a label does not compile. */
  etiquetas: Record<Permission, string>;
}

export interface TextosUsuarios {
  titulo: string;
  intro: string;
  cargando: string;
  vacio: string;
  estados: Record<"invitada" | "activa" | "desactivada", string>;
  sinNombre: string;
  invitar: {
    titulo: string;
    email: string;
    rol: string;
    permisosExtra: string;
    accion: string;
    hecho: string;
  };
  acciones: {
    cambiarRol: string;
    desactivar: string;
    reactivar: string;
    revocar: string;
    permisos: string;
    guardar: string;
    cancelar: string;
  };
  confirmarDesactivar: { pregunta: string; aviso: string; si: string };
  confirmarRevocar: { pregunta: string; si: string };
  hecho: { rol: string; desactivada: string; reactivada: string; revocada: string; permisos: string };
}

export interface TextosRoles {
  titulo: string;
  intro: string;
  cargando: string;
  sistema: string;
  sistemaAviso: string;
  cantidadPermisos: string;
  crear: { titulo: string; clave: string; ayudaClave: string; nombre: string; permisos: string; accion: string; hecho: string };
  acciones: { editar: string; guardar: string; cancelar: string };
  hecho: { actualizado: string };
}

/** Panel > Auditoría (RF2). One label per catalog action and entity: a new one without label does not compile. */
export interface TextosAuditoria {
  titulo: string;
  intro: string;
  cargando: string;
  vacio: string;
  error: string;
  reintentar: string;
  sistema: string;
  sinNombre: string;
  filtros: {
    titulo: string;
    desde: string;
    hasta: string;
    usuario: string;
    accion: string;
    entidad: string;
    todos: string;
    todas: string;
    limpiar: string;
    rangoInvalido: string;
    usuariosAyuda: string;
  };
  columnas: { fecha: string; usuario: string; accion: string; entidad: string; motivo: string; autorizadoPor: string };
  detalle: { ver: string; ocultar: string; antes: string; despues: string; sinDatos: string; si: string; no: string; sinValor: string };
  masResultados: string;
  cargandoMas: string;
  fin: string;
  acciones: Record<AuditAccion, string>;
  entidades: Record<AuditEntidad, string>;
  /** Labels of the fields stored in `antes` / `después`. */
  claves: Record<string, string>;
}

/** Mi cuenta del comensal (RF3, R6, R7). Los textos con {llaves} se rellenan con rellenar(). */
export interface TextosCuenta {
  cargando: string;
  /** Cerrar la sesión desde Mi cuenta. */
  salir: string;
  sinSesion: { titulo: string; texto: string; accion: string };
  registro: {
    titulo: string;
    texto: string;
    nombre: string;
    telefono: string;
    telefonoAyuda: string;
    acepto: string;
    /** Pendiente: todavía no existe el texto legal de la política (ver docs/features/roles-y-acceso.md §14). */
    politicaEnlace: string;
    politicaPendiente: string;
    accion: string;
    hecho: string;
  };
  datos: {
    titulo: string;
    nombre: string;
    telefono: string;
    sinTelefono: string;
    email: string;
    consentimiento: string;
    editar: string;
    guardar: string;
    cancelar: string;
    hecho: string;
  };
  baja: {
    titulo: string;
    texto: string;
    accion: string;
    confirmarTitulo: string;
    confirmarTexto: string;
    confirmarPersonal: string;
    confirmarAccion: string;
    cancelar: string;
    enCurso: string;
    error: string;
  };
}

export interface BarCopy {
  marca: {
    lema: string;
    descripcion: string;
  };
  comensal: {
    nav: NavItem[];
    vacio: Record<"hoy" | "carta" | "mesa" | "pedir" | "cuenta", { titulo: string; texto: string }>;
  };
  mozo: { titulo: string; permiso: Permission; nav: NavItem[]; vacio: { titulo: string; texto: string } };
  cocina: { titulo: string; permiso: Permission; vacio: { titulo: string; texto: string } };
  panel: { titulo: string; nav: NavItem[]; vacio: { titulo: string; texto: string } };
  acceso: {
    ingresar: { titulo: string; texto: string; sinConfigurar: string };
    cerrarSesion: string;
    verificando: string;
    sinSesion: { titulo: string; texto: string; accion: string };
    sinAcceso: { titulo: string; texto: string; volver: string };
    errorIngreso: string;
    continuando: string;
  };
  cuenta: TextosCuenta;
  erroresApi: MensajesApi;
  permisos: TextosPermisos;
  usuarios: TextosUsuarios;
  roles: TextosRoles;
  auditoria: TextosAuditoria;
  conexion: { sinConexion: string; detalle: string };
  errores: {
    noEncontradoTitulo: string;
    noEncontradoTexto: string;
    errorTitulo: string;
    errorTexto: string;
    reintentar: string;
    volverAlInicio: string;
  };
}

export interface Bar {
  bar: BarIdentity;
  theme: BarTheme;
  copy: BarCopy;
}
